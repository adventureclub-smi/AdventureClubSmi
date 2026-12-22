import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import {
  equipmentPermissions,
  equipmentUsage,
  notifyEquipmentApproved,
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

  if (action === "delete") {
    if (!permissions.canDelete) {
      return NextResponse.json(
        { message: "Only the Admin, President or Equipment Head can delete requests." },
        { status: 403 }
      );
    }
    await prisma.equipmentCheckout.delete({ where: { id } });
    return NextResponse.json({ success: true });
  }

  if (action === "approve" || action === "reject") {
    const slot = permissions.approvalSlot;
    if (!slot) {
      return NextResponse.json(
        { message: "Only the President and the Equipment Head can approve." },
        { status: 403 }
      );
    }
    if (checkout.status !== "PENDING") {
      return NextResponse.json({ message: "This request was already handled." }, { status: 400 });
    }

    if (action === "reject") {
      const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;
      const updated = await prisma.equipmentCheckout.update({
        where: { id },
        data: {
          status: "REJECTED",
          decidedById: user.id,
          decidedByName: user.fullName,
          decidedAt: new Date(),
          rejectReason: reason,
        },
      });
      return NextResponse.json(updated);
    }

    const approvedField = slot === "president" ? "presidentApprovedById" : "equipmentHeadApprovedById";
    if (checkout[approvedField]) {
      return NextResponse.json({ message: "You've already approved this one." }, { status: 400 });
    }

    // Check stock on each approval, so the second approver never sends out
    // gear that's already gone with someone else.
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

    const now = new Date();
    // Conditional writes: if both heads tap Approve at the same moment, each
    // records its own half and exactly one of them flips the status below.
    await prisma.equipmentCheckout.updateMany({
      // Missing and null both mean "not approved yet" (older requests
      // predate these fields, and a plain null match skips missing ones).
      where: {
        id,
        status: "PENDING",
        OR: [{ [approvedField]: null }, { [approvedField]: { isSet: false } }],
      },
      data:
        slot === "president"
          ? { presidentApprovedById: user.id, presidentApprovedByName: user.fullName, presidentApprovedAt: now }
          : { equipmentHeadApprovedById: user.id, equipmentHeadApprovedByName: user.fullName, equipmentHeadApprovedAt: now },
    });

    const current = await prisma.equipmentCheckout.findUnique({ where: { id } });
    if (current && current.status === "PENDING" && current.presidentApprovedById && current.equipmentHeadApprovedById) {
      const flipped = await prisma.equipmentCheckout.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "APPROVED", decidedById: user.id, decidedByName: user.fullName, decidedAt: now },
      });
      const updated = await prisma.equipmentCheckout.findUnique({ where: { id } });
      if (flipped.count === 1 && updated) {
        try {
          await notifyEquipmentApproved(updated);
        } catch (error) {
          console.error("Equipment approval email failed:", error);
        }
      }
      return NextResponse.json(updated);
    }

    return NextResponse.json(current);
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
    if (!(isRequester || permissions.canApprove || permissions.canManageInventory)) {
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
