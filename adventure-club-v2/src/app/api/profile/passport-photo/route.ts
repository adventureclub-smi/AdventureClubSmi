import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { verifyToken } from "@/lib/auth";
import { ImageProcessingError, uploadBuffer } from "@/lib/storage";

// Passport-size photo for trek permits (the forest department asks for one
// per person). Separate from the government ID, and not locked by it.
const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("token")?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ message: "Please log in again." }, { status: 401 });
    }

    const form = await req.formData();
    const file = form.get("file");

    if (!(file instanceof File) || !file.type.startsWith("image/")) {
      return NextResponse.json({ message: "Please choose a photo (JPG or PNG)." }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json({ message: "That photo is too large (max 10 MB)." }, { status: 400 });
    }

    // Compressed but never cropped, so nobody's face gets cut off.
    const uploaded = await uploadBuffer(Buffer.from(await file.arrayBuffer()), file.type, {
      folder: "AdventureClub/PassportPhotos",
      maxSizeKB: 400,
    });

    const updated = await prisma.user.update({
      where: { id: payload.id },
      data: {
        passportPhotoUrl: uploaded.secure_url,
        passportPhotoUploadedAt: new Date(),
      },
      select: { passportPhotoUrl: true, passportPhotoUploadedAt: true },
    });

    return NextResponse.json({ message: "Passport photo saved.", ...updated });
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      {
        message:
          error instanceof ImageProcessingError ? error.message : "Couldn't upload the photo. Please try again.",
      },
      { status: 500 }
    );
  }
}
