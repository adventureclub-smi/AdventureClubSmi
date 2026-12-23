import BookingManager from "@/components/admin/BookingManager";
import { requireAdminAccess } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminAccess(["FULL", "FINANCE", "VISUAL", "BOOKING"]);

  const { id } = await params;

  const trek = await prisma.trek.findUnique({ where: { id }, select: { title: true } });

  return <BookingManager trekId={id} trekTitle={trek?.title} />;
}
