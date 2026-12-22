import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { equipmentPermissions, equipmentUsage, listApprovers } from "@/lib/equipment";

// Everything the Equipment page needs in one go: the viewer's permissions,
// the inventory with live availability, recent checkouts, and the upcoming
// treks/events to pick from when filling a request.
export async function GET() {
  const user = await getCurrentUser();
  const permissions = equipmentPermissions(user);

  if (!user || !permissions.canView) {
    return NextResponse.json({ message: "Not allowed" }, { status: 403 });
  }

  const recentCutoff = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);

  const [equipment, usage, checkouts, treks, approvers] = await Promise.all([
    prisma.equipment.findMany({
      where: { archived: false },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
    equipmentUsage(),
    prisma.equipmentCheckout.findMany({
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    prisma.trek.findMany({
      where: { isHistorical: false, date: { gte: recentCutoff } },
      orderBy: { date: "asc" },
      select: { id: true, title: true, date: true, type: true },
      take: 30,
    }),
    listApprovers(),
  ]);

  const items = equipment.map((item) => {
    const out = usage.out.get(item.id) || 0;
    return {
      ...item,
      out,
      pending: usage.pending.get(item.id) || 0,
      available: Math.max(0, item.totalQuantity - out),
    };
  });

  return NextResponse.json({
    me: {
      id: user.id,
      name: user.fullName,
      phone: user.phoneNumber,
      clubRole: user.clubRole,
      ...permissions,
    },
    items,
    checkouts,
    treks,
    approvers,
  });
}
