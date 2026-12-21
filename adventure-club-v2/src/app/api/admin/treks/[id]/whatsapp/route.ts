import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";

// Free treks/workshops skip the payment portal entirely (approval
// auto-verifies payment — see updateRegistrationStatus), so they never pick
// up paymentPortal: true the way a paid trek's registrations do once a
// payment proof is submitted or an admin adds them manually. The Payments
// tab's own /api/admin/payments/[trekId] route gates on that flag, which
// would make this list permanently empty for exactly the entries it needs
// to show — so this queries registrations directly instead.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();

  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  }

  try {
    const { id } = await params;

    const trek = await prisma.trek.findUnique({
      where: { id },
      select: { whatsappGroupLink: true, type: true, price: true },
    });

    if (!trek) {
      return NextResponse.json({ message: "Trek not found." }, { status: 404 });
    }

    const registrations = await prisma.registration.findMany({
      where: {
        trekId: id,
        status: { in: ["APPROVED", "COMPLETED", "MISSED"] },
        // Paid treks: only people whose initial payment is verified belong
        // in the group. Free entries: everyone approved.
        ...(trek.price > 0
          ? {
              OR: [
                { initialPaymentPaid: true },
                { offlinePaymentVerified: true },
                // "Paid at once" covers the initial payment too.
                { finalPaymentPaid: true, finalPaymentPaidAtOnce: true },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        isGuest: true,
        guestName: true,
        guestPhoneNumber: true,
        guestYear: true,
        whatsappInviteSentAt: true,
        whatsappGroupJoined: true,
        whatsappLinkClickedAt: true,
        initialPaymentPaid: true,
        offlinePaymentVerified: true,
        finalPaymentPaid: true,
        finalPaymentPaidAtOnce: true,
        user: {
          select: { fullName: true, clubId: true, phoneNumber: true, year: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      registrations,
      whatsappGroupLink: trek.whatsappGroupLink,
      isWorkshop: trek.type === "WORKSHOP",
      isFree: trek.price === 0,
    });
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      { message: "Failed to load WhatsApp list." },
      { status: 500 }
    );
  }
}


// Save the group's invite link from the WhatsApp tab itself (the same field
// Trip Centre edits, so the two always agree). Empty clears it.
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();

  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const { whatsappGroupLink } = await req.json();
    const link = typeof whatsappGroupLink === "string" ? whatsappGroupLink.trim() : "";

    if (link && !/^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//i.test(link)) {
      return NextResponse.json(
        { message: "That doesn't look like a WhatsApp group link (it should start with https://chat.whatsapp.com/)." },
        { status: 400 }
      );
    }

    await prisma.trek.update({
      where: { id },
      data: { whatsappGroupLink: link || null },
    });

    return NextResponse.json({ whatsappGroupLink: link || null });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ message: "Failed to save the link." }, { status: 500 });
  }
}
