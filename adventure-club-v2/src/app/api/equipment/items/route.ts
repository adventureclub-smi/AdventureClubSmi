import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { equipmentPermissions } from "@/lib/equipment";
import { EQUIPMENT_CATEGORIES } from "@/lib/equipment-shared";

// Add a new item to the inventory.
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!equipmentPermissions(user).canManageInventory) {
    return NextResponse.json({ message: "Only the heads or logistics team can edit equipment." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const quantity = Math.floor(Number(body.totalQuantity));

  if (!name) {
    return NextResponse.json({ message: "Give the item a name." }, { status: 400 });
  }
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 9999) {
    return NextResponse.json({ message: "Quantity must be at least 1." }, { status: 400 });
  }

  const category = EQUIPMENT_CATEGORIES.includes(body.category) ? body.category : "Other";
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 500) : null;

  const item = await prisma.equipment.create({
    data: { name, category, totalQuantity: quantity, notes },
  });

  return NextResponse.json(item);
}
