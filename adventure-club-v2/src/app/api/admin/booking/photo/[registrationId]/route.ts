import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";
import { getAdminAccessLevel } from "@/lib/admin-access";

// Passport-size photo as a JPG under 1 MB, named after the person — what
// govt permit sites usually ask for. Stored copies are WebP, so this
// converts (and shrinks further if needed) on the way out.
const LIMIT = 1024 * 1024 - 16 * 1024; // a little headroom under 1 MB
const ALLOWED = ["FULL", "FINANCE", "VISUAL", "BOOKING"];

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ registrationId: string }> }
) {
  const admin = await requireAdmin();
  if (!admin || !ALLOWED.includes(getAdminAccessLevel(admin))) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  }

  const { registrationId } = await params;
  const registration = await prisma.registration.findUnique({
    where: { id: registrationId },
    select: {
      registrationNumber: true,
      bookingNameOverride: true,
      user: { select: { fullName: true, passportPhotoUrl: true } },
    },
  });

  const url = registration?.user?.passportPhotoUrl;
  const base = process.env.R2_PUBLIC_URL;
  // Only ever fetch from our own storage bucket.
  if (!url || !base || !url.startsWith(`${base}/`)) {
    return NextResponse.json({ message: "No passport photo on file." }, { status: 404 });
  }

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch ${res.status}`);
    const source = Buffer.from(await res.arrayBuffer());

    let out: Buffer | null = null;
    let width: number | undefined;
    for (const quality of [92, 85, 75, 65, 55]) {
      out = await sharp(source)
        .rotate()
        .resize(width ? { width } : undefined)
        .flatten({ background: "#ffffff" })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (out.length <= LIMIT) break;
    }
    // Still too big (huge original): scale down until it fits.
    if (out && out.length > LIMIT) {
      const meta = await sharp(source).metadata();
      width = meta.width || 1200;
      while (out.length > LIMIT && width > 200) {
        width = Math.round(width * 0.8);
        out = await sharp(source)
          .rotate()
          .resize({ width })
          .flatten({ background: "#ffffff" })
          .jpeg({ quality: 80, mozjpeg: true })
          .toBuffer();
      }
    }

    const name = (registration?.bookingNameOverride || registration?.user?.fullName || "photo")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const filename = `${name}_${registration?.registrationNumber || registrationId}.jpg`;

    return new NextResponse(new Uint8Array(out!), {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ message: "Couldn't prepare the photo." }, { status: 500 });
  }
}
