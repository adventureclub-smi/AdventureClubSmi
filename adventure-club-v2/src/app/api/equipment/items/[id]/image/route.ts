import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { equipmentPermissions } from "@/lib/equipment";
import { ImageProcessingError, uploadBuffer } from "@/lib/storage";

const MAX_BYTES = 8 * 1024 * 1024;

// Set an item's photo, from either an uploaded file (multipart "file") or a
// pasted https image link ({ url }). A linked image is downloaded and stored
// in our own bucket, so the photo keeps working if the shop changes its page.
// { remove: true } clears it.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!equipmentPermissions(user).canManageInventory) {
    return NextResponse.json({ message: "Only the heads or logistics team can edit equipment." }, { status: 403 });
  }

  const { id } = await params;
  const item = await prisma.equipment.findUnique({ where: { id } });
  if (!item) return NextResponse.json({ message: "Item not found." }, { status: 404 });

  let buffer: Buffer;
  let contentType: string;

  try {
    if ((request.headers.get("content-type") || "").includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ message: "Pick a photo." }, { status: 400 });
      }
      if (file.size > MAX_BYTES) {
        return NextResponse.json({ message: "That photo is too big (max 8 MB)." }, { status: 400 });
      }
      buffer = Buffer.from(await file.arrayBuffer());
      contentType = file.type || "image/jpeg";
    } else {
      const body = await request.json().catch(() => ({}));

      if (body.remove === true) {
        const updated = await prisma.equipment.update({ where: { id }, data: { imageUrl: null } });
        return NextResponse.json(updated);
      }

      let url: URL;
      try {
        url = new URL(String(body.url || "").trim());
      } catch {
        return NextResponse.json({ message: "That doesn't look like a link." }, { status: 400 });
      }
      if (url.protocol !== "https:") {
        return NextResponse.json({ message: "Use an https:// image link." }, { status: 400 });
      }

      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
      contentType = (res.headers.get("content-type") || "").split(";")[0].trim();
      if (!res.ok || !contentType.startsWith("image/")) {
        return NextResponse.json(
          { message: "That link isn't an image. Right-click the picture and use \"Copy image address\"." },
          { status: 400 }
        );
      }
      const bytes = await res.arrayBuffer();
      if (bytes.byteLength > MAX_BYTES) {
        return NextResponse.json({ message: "That image is too big (max 8 MB)." }, { status: 400 });
      }
      buffer = Buffer.from(bytes);
    }

    const uploaded = await uploadBuffer(buffer, contentType, {
      folder: "equipment",
      // Keep the whole product in frame (shop photos are often wide or tall);
      // the page shows it letterboxed on a light tile.
      maxSizeKB: 250,
    });

    const updated = await prisma.equipment.update({
      where: { id },
      data: { imageUrl: uploaded.secure_url },
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof ImageProcessingError) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    console.error("Equipment image upload failed:", error);
    return NextResponse.json({ message: "Couldn't save the photo. Try another one." }, { status: 500 });
  }
}
