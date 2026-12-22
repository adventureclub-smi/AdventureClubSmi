import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";

// "Didn't show up": the person didn't come on the trek, so the final
// installment isn't owed. Their final payment is locked so they aren't asked
// to pay it, and attendance is set to absent. Undo unlocks the final payment
// again (if the initial was paid) and leaves attendance as it is.
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();

  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  }

  try {
    const { registrationId, noShow } = await req.json();

    if (typeof registrationId !== "string" || !registrationId) {
      return NextResponse.json({ message: "Missing registration." }, { status: 400 });
    }

    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      select: {
        finalPaymentPaid: true,
        initialPaymentPaid: true,
        offlinePaymentVerified: true,
      },
    });

    if (!registration) {
      return NextResponse.json({ message: "Registration not found." }, { status: 404 });
    }

    if (noShow) {
      if (registration.finalPaymentPaid) {
        return NextResponse.json(
          { message: "Their final payment is already paid. Undo that first." },
          { status: 400 }
        );
      }

      await prisma.registration.update({
        where: { id: registrationId },
        data: {
          finalPaymentNoShow: true,
          finalPaymentDidNotPay: false,
          finalPaymentUnlocked: false,
          attendanceMarked: false,
          attendanceMarkedAt: null,
          attendanceAbsent: true,
        },
      });
    } else {
      const initialPaid = registration.initialPaymentPaid || registration.offlinePaymentVerified;

      await prisma.registration.update({
        where: { id: registrationId },
        data: {
          finalPaymentNoShow: false,
          ...(initialPaid ? { finalPaymentUnlocked: true } : {}),
        },
      });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error(err);

    return NextResponse.json({ message: "Failed to update." }, { status: 500 });
  }
}
