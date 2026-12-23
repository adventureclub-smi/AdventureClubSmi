import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";
import { getAdminAccessLevel } from "@/lib/admin-access";
import { ImageProcessingError, uploadBuffer } from "@/lib/storage";

// Lets a full-access admin upload a student's govt ID or passport-size photo
// on their behalf (e.g. the student sent the documents over WhatsApp).
// Same storage folders and fields as the student's own upload routes.
const VALID_TYPES = ["PAN", "VOTER_ID", "PASSPORT", "DRIVING_LICENSE"];
const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();

  if (!admin || getAdminAccessLevel(admin) !== "FULL") {
    return NextResponse.json({ message: "Only full-access admins can do this." }, { status: 403 });
  }

  try {
    const { id } = await params;
    const form = await req.formData();
    const kind = form.get("kind");
    const file = form.get("file");

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, govtIdImageUrl: true },
    });

    if (!target) {
      return NextResponse.json({ message: "Student not found." }, { status: 404 });
    }

    if (file instanceof File && file.size > MAX_BYTES) {
      return NextResponse.json({ message: "That file is too large (max 10 MB)." }, { status: 400 });
    }

    if (kind === "passportPhoto") {
      if (!(file instanceof File) || !file.type.startsWith("image/")) {
        return NextResponse.json({ message: "Please choose a photo (JPG or PNG)." }, { status: 400 });
      }

      const uploaded = await uploadBuffer(Buffer.from(await file.arrayBuffer()), file.type, {
        folder: "AdventureClub/PassportPhotos",
        maxSizeKB: 400,
      });

      const updated = await prisma.user.update({
        where: { id },
        data: { passportPhotoUrl: uploaded.secure_url, passportPhotoUploadedAt: new Date() },
        select: { passportPhotoUrl: true, passportPhotoUploadedAt: true },
      });

      return NextResponse.json({ message: "Passport photo saved.", ...updated });
    }

    if (kind === "govtId") {
      const idType = String(form.get("idType") || "");
      const idNumber = String(form.get("idNumber") || "").trim();

      if (!VALID_TYPES.includes(idType)) {
        return NextResponse.json({ message: "Select a valid ID type." }, { status: 400 });
      }

      if (!idNumber) {
        return NextResponse.json({ message: "ID number is required." }, { status: 400 });
      }

      let imageUrl = target.govtIdImageUrl;

      if (file instanceof File && file.size > 0) {
        if (!file.type.startsWith("image/")) {
          return NextResponse.json({ message: "Please choose a photo of the ID (JPG or PNG)." }, { status: 400 });
        }
        const uploaded = await uploadBuffer(Buffer.from(await file.arrayBuffer()), file.type, {
          folder: "AdventureClub/GovtIds",
        });
        imageUrl = uploaded.secure_url;
      }

      if (!imageUrl) {
        return NextResponse.json({ message: "Please upload a photo of the ID." }, { status: 400 });
      }

      // An admin uploading it has the document in hand, so it counts as
      // verified straight away. The lock is left as it was.
      const updated = await prisma.user.update({
        where: { id },
        data: {
          govtIdType: idType,
          govtIdNumber: idNumber,
          govtIdImageUrl: imageUrl,
          govtIdStatus: "VERIFIED",
          govtIdSubmittedAt: new Date(),
          govtIdVerifiedAt: new Date(),
        },
        select: {
          govtIdType: true,
          govtIdNumber: true,
          govtIdImageUrl: true,
          govtIdStatus: true,
          govtIdLocked: true,
        },
      });

      return NextResponse.json({ message: "Government ID saved.", ...updated });
    }

    return NextResponse.json({ message: "Unknown document type." }, { status: 400 });
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      {
        message:
          error instanceof ImageProcessingError ? error.message : "Couldn't upload. Please try again.",
      },
      { status: 500 }
    );
  }
}
