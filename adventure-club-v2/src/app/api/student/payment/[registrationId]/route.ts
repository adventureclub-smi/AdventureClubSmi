import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import {
  canAccessRegistrationPayment,
  parsePaymentLeg,
  paymentBlockReason,
} from "@/lib/payment-eligibility";

export async function GET(
  req: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      registrationId: string;
    }>;
  }
) {
  try {
    const { registrationId } =
      await params;

    const registration =
      await prisma.registration.findUnique({
        where: {
          id: registrationId,
        },

        include: {
          trek: true,
          // Only what the payment page shows — never the whole account.
          user: { select: { fullName: true } },
        },
      });

    if (!registration) {
      return NextResponse.json(
        {
          message:
            "Registration not found.",
        },
        {
          status: 404,
        }
      );
    }

    const viewer = await getCurrentUser();
    if (!canAccessRegistrationPayment(registration, viewer)) {
      return NextResponse.json(
        { message: viewer ? "This payment link belongs to another account." : "Please log in to see this payment." },
        { status: viewer ? 403 : 401 }
      );
    }

    // Re-checked on every load, so a "Pay" link from an older email stops
    // working the moment an admin moves the registration back to Waiting.
    const blocked = paymentBlockReason(
      registration,
      parsePaymentLeg(req.nextUrl.searchParams.get("type"))
    );
    if (blocked) {
      return NextResponse.json({ message: blocked }, { status: 409 });
    }

    return NextResponse.json(
      registration
    );
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      {
        message:
          "Failed to load payment details.",
      },
      {
        status: 500,
      }
    );
  }
}