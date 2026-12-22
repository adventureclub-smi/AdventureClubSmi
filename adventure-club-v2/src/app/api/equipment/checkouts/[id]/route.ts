import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import {
  equipmentPermissions,
  equipmentUsage,
  notifyEquipmentApproved,
  notifyEquipmentReturned,
} from "@/lib/equipment";
import {
  PRESIDENT_ROLE,
  awaitsMyApproval,
  canApproveCheckout,
  isFullyApproved,
  needsApproverApproval,
} from "@/lib/equipment-shared";

// Move a checkout along: approve / reject (the picked approver or the
// President), return (inventory managers or the requester), cancel (the
// requester or an approver, while pending), delete.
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

  const canDecide = canApproveCheckout(user, checkout);

  if (action === "approve" || action === "reject") {
    if (!canDecide) {
      return NextResponse.json(
        {
          message: checkout.approverName
            ? `Only ${checkout.approverName} and the President can approve this one.`
            : "Only the President can approve this one.",
        },
        { status: 403 }
      );
    }
    if (checkout.status !== "PENDING") {
      return NextResponse.json({ message: "This request was already handled." }, { status: 400 });
    }

    const now = new Date();

    if (action === "reject") {
      const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;
      await prisma.equipmentCheckout.updateMany({
        where: { id, status: "PENDING" },
        data: {
          status: "REJECTED",
          decidedById: user.id,
          decidedByName: user.fullName,
          decidedAt: now,
          rejectReason: reason,
        },
      });
      return NextResponse.json(await prisma.equipmentCheckout.findUnique({ where: { id } }));
    }

    // Stock may have gone out with another request since this one was filed.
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

    if (!awaitsMyApproval(user, checkout)) {
      const message =
        user.clubRole === PRESIDENT_ROLE && checkout.presidentApprovedById !== user.id
          ? `${checkout.presidentApprovedByName || "A President"} has already approved this as President.`
          : "You've already approved this one.";
      return NextResponse.json({ message }, { status: 400 });
    }

    // Record this person's half(s). Conditional writes, so taps at the same
    // moment never overwrite each other; missing and null both mean "not yet".
    if (user.clubRole === PRESIDENT_ROLE && !checkout.presidentApprovedById) {
      await prisma.equipmentCheckout.updateMany({
        where: {
          id,
          status: "PENDING",
          OR: [{ presidentApprovedById: null }, { presidentApprovedById: { isSet: false } }],
        },
        data: { presidentApprovedById: user.id, presidentApprovedByName: user.fullName, presidentApprovedAt: now },
      });
    }
    if (needsApproverApproval(checkout) && checkout.approverId === user.id && !checkout.approverApprovedAt) {
      await prisma.equipmentCheckout.updateMany({
        where: {
          id,
          status: "PENDING",
          OR: [{ approverApprovedAt: null }, { approverApprovedAt: { isSet: false } }],
        },
        data: { approverApprovedAt: now },
      });
    }

    const current = await prisma.equipmentCheckout.findUnique({ where: { id } });
    if (!current || current.status !== "PENDING" || !isFullyApproved(current)) {
      return NextResponse.json(current);
    }

    // Both halves in: the gear goes out. Exactly one caller flips it and emails.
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
    if (!(isRequester || canDecide || permissions.canManageInventory)) {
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
