import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { equipmentPermissions, equipmentUsage } from "@/lib/equipment";
import { EQUIPMENT_CATEGORIES } from "@/lib/equipment-shared";

// Edit an item, or remove it (archived: true). A removed item disappears
// from the inventory and the cart, but past checkouts still list it.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!equipmentPermissions(user).canManageInventory) {
    return NextResponse.json({ message: "Only the heads or logistics team can edit equipment." }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.equipment.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ message: "Item not found." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const data: {
    name?: string;
    category?: string;
    totalQuantity?: number;
    notes?: string | null;
    archived?: boolean;
  } = {};

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
    if (!name) return NextResponse.json({ message: "Give the item a name." }, { status: 400 });
    data.name = name;
  }

  if (body.category !== undefined) {
    data.category = EQUIPMENT_CATEGORIES.includes(body.category) ? body.category : "Other";
  }

  if (body.notes !== undefined) {
    data.notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 500) : null;
  }

  const usage = await equipmentUsage();
  const out = usage.out.get(id) || 0;

  if (body.totalQuantity !== undefined) {
    const quantity = Math.floor(Number(body.totalQuantity));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 9999) {
      return NextResponse.json({ message: "Quantity must be at least 1." }, { status: 400 });
    }
    if (quantity < out) {
      return NextResponse.json(
        { message: `${out} of these are out right now, so the total can't go below ${out}.` },
        { status: 400 }
      );
    }
    data.totalQuantity = quantity;
  }

  if (body.archived === true) {
    if (out > 0) {
      return NextResponse.json(
        { message: `${out} of these are still out. Mark them returned before removing the item.` },
        { status: 400 }
      );
    }
    data.archived = true;
  }

  const item = await prisma.equipment.update({ where: { id }, data });
  return NextResponse.json(item);
}
