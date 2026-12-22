import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import {
  equipmentPermissions,
  equipmentUsage,
  notifyEquipmentApproved,
  notifyEquipmentRejected,
  notifyEquipmentReturned,
} from "@/lib/equipment";

// Move a checkout along: approve / reject (heads), return (heads, logistics
// team, or whoever requested it), cancel (the requester, while pending).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  const permissions = equipmentPermissions(user);
  if (!user || !permissions.canView) {
    return NextResponse.json({ message: "Not allowed" }, { status: 403 });
  }

  const { id } = await params;
  const checkout = await prisma.equipmentCheckout.findUnique({ where: { id } });
  if (!checkout) {
    return NextResponse.json({ message: "Request not found." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const action = body.action;
  const isRequester = checkout.requestedById === user.id;

  if (action === "approve" || action === "reject") {
    if (!permissions.canApprove) {
      return NextResponse.json(
        { message: "Only the Admin, President or Logistics Head can approve." },
        { status: 403 }
      );
    }
    if (checkout.status !== "PENDING") {
      return NextResponse.json({ message: "This request was already handled." }, { status: 400 });
    }

    if (action === "approve") {
      const usage = await equipmentUsage();
      const equipment = await prisma.equipment.findMany({
        where: { id: { in: checkout.items.map((i) => i.equipmentId) } },
      });
      for (const line of checkout.items) {
        const item = equipment.find((e) => e.id === line.equipmentId);
        const available = item ? item.totalQuantity - (usage.out.get(item.id) || 0) : 0;
        if (line.quantity > available) {
          return NextResponse.json(
            { message: `Only ${Math.max(0, available)} ${line.name} in the store right now, ${line.quantity} requested.` },
            { status: 400 }
          );
        }
      }
    }

    const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;
    const updated = await prisma.equipmentCheckout.update({
      where: { id },
      data: {
        status: action === "approve" ? "APPROVED" : "REJECTED",
        decidedById: user.id,
        decidedByName: user.fullName,
        decidedAt: new Date(),
        rejectReason: action === "reject" ? reason : null,
      },
    });

    try {
      if (action === "approve") await notifyEquipmentApproved(updated);
      else await notifyEquipmentRejected(updated);
    } catch (error) {
      console.error("Equipment decision email failed:", error);
    }

    return NextResponse.json(updated);
  }

  if (action === "return") {
    if (!(permissions.canManageInventory || isRequester)) {
      return NextResponse.json({ message: "Not allowed" }, { status: 403 });
    }
    if (checkout.status !== "APPROVED") {
      return NextResponse.json({ message: "Only equipment that's out can be marked returned." }, { status: 400 });
    }

    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;
    const updated = await prisma.equipmentCheckout.update({
      where: { id },
      data: {
        status: "RETURNED",
        returnedAt: new Date(),
        returnedMarkedByName: user.fullName,
        returnNote: note,
      },
    });

    try {
      await notifyEquipmentReturned(updated);
    } catch (error) {
      console.error("Equipment return email failed:", error);
    }

    return NextResponse.json(updated);
  }

  if (action === "cancel") {
    if (!(isRequester || permissions.canApprove)) {
      return NextResponse.json({ message: "Not allowed" }, { status: 403 });
    }
    if (checkout.status !== "PENDING") {
      return NextResponse.json({ message: "Only a pending request can be cancelled." }, { status: 400 });
    }
    const updated = await prisma.equipmentCheckout.update({
      where: { id },
      data: { status: "CANCELLED" },
    });
    return NextResponse.json(updated);
  }

  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
