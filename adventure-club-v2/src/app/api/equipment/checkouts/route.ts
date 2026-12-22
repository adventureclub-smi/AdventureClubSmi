import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { equipmentPermissions, equipmentUsage, listApprovers, notifyApproverOfRequest } from "@/lib/equipment";
import { parseEquipmentDate } from "@/lib/equipment-shared";

// Clear history: delete every finished request (returned, rejected,
// cancelled). Pending requests and gear that's still out are kept.
export async function DELETE() {
  const user = await getCurrentUser();
  if (!equipmentPermissions(user).canDelete) {
    return NextResponse.json(
      { message: "Only the Admin, President or Equipment Head can clear history." },
      { status: 403 }
    );
  }
  const result = await prisma.equipmentCheckout.deleteMany({
    where: { status: { in: ["RETURNED", "REJECTED", "CANCELLED"] } },
  });
  return NextResponse.json({ deleted: result.count });
}

// File a request to take equipment out (the "cart" checkout).
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !equipmentPermissions(user).canRequest) {
    return NextResponse.json({ message: "Not allowed" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));

  const purpose = typeof body.purpose === "string" ? body.purpose.trim().slice(0, 160) : "";
  const takenByName = typeof body.takenByName === "string" ? body.takenByName.trim().slice(0, 120) : "";
  const takenByPhone =
    typeof body.takenByPhone === "string" && body.takenByPhone.trim() ? body.takenByPhone.trim().slice(0, 20) : null;
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 1000) : null;
  const takeOutDate = parseEquipmentDate(body.takeOutDate);
  const returnDate = parseEquipmentDate(body.returnDate);
  const trekId = typeof body.trekId === "string" && /^[a-f0-9]{24}$/.test(body.trekId) ? body.trekId : null;

  if (!purpose) return NextResponse.json({ message: "Say what event this is for." }, { status: 400 });
  if (!takenByName) return NextResponse.json({ message: "Say who is taking it out." }, { status: 400 });
  if (!takeOutDate || !returnDate) {
    return NextResponse.json({ message: "Pick the take-out and return dates." }, { status: 400 });
  }
  if (returnDate < takeOutDate) {
    return NextResponse.json({ message: "The return date can't be before the take-out date." }, { status: 400 });
  }

  const approver = (await listApprovers()).find((a) => a.id === body.approverId);
  if (!approver) {
    return NextResponse.json({ message: "Pick who should approve it." }, { status: 400 });
  }

  // Merge duplicate lines and drop empty ones.
  const wanted = new Map<string, number>();
  for (const line of Array.isArray(body.items) ? body.items : []) {
    const quantity = Math.floor(Number(line?.quantity));
    if (typeof line?.equipmentId !== "string" || !Number.isFinite(quantity) || quantity < 1) continue;
    wanted.set(line.equipmentId, (wanted.get(line.equipmentId) || 0) + quantity);
  }
  if (wanted.size === 0) {
    return NextResponse.json({ message: "Add at least one item to the cart." }, { status: 400 });
  }

  const equipment = await prisma.equipment.findMany({
    where: { id: { in: [...wanted.keys()] }, archived: false },
  });
  if (equipment.length !== wanted.size) {
    return NextResponse.json({ message: "One of the items was removed. Refresh and try again." }, { status: 400 });
  }

  const usage = await equipmentUsage();
  for (const item of equipment) {
    const available = item.totalQuantity - (usage.out.get(item.id) || 0);
    if ((wanted.get(item.id) || 0) > available) {
      return NextResponse.json(
        { message: `Only ${Math.max(0, available)} ${item.name} available right now.` },
        { status: 400 }
      );
    }
  }

  const checkout = await prisma.equipmentCheckout.create({
    data: {
      items: equipment.map((item) => ({
        equipmentId: item.id,
        name: item.name,
        quantity: wanted.get(item.id) || 1,
      })),
      purpose,
      trekId,
      takenByName,
      takenByPhone,
      takeOutDate,
      returnDate,
      notes,
      status: "PENDING",
      requestedById: user.id,
      requestedByName: user.fullName,
      approverId: approver.id,
      approverName: approver.name,
      approverRole: approver.clubRole,
    },
  });

  try {
    await notifyApproverOfRequest(checkout);
  } catch (error) {
    console.error("Equipment request email failed:", error);
  }

  return NextResponse.json(checkout);
}
