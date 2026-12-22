import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";

// Saves the admin's own note on one payment leg. Not shown to students.
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();

  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  }

  try {
    const { registrationId, type, note } = await req.json();

    if (typeof registrationId !== "string" || !registrationId) {
      return NextResponse.json({ message: "Missing registration." }, { status: 400 });
    }

    const text = typeof note === "string" ? note.trim().slice(0, 1000) : "";
    const value = text || null;

    const data =
      type === "FINAL"
        ? { finalPaymentNote: value }
        : type === "SECOND"
        ? { secondPaymentNote: value }
        : { initialPaymentNote: value };

    await prisma.registration.update({ where: { id: registrationId }, data });

    return NextResponse.json({ success: true, note: value });
  } catch (err) {
    console.error(err);

    return NextResponse.json({ message: "Failed to save note." }, { status: 500 });
  }
}
