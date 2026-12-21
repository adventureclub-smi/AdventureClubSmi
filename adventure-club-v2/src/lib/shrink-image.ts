// Browser-only: shrink a photo before upload so it always fits under the
// hosting limit for one request (about 4.5 MB), whatever size was picked.
// Steps down quality, then size, until it is under targetBytes. If the
// browser can't read the image (e.g. some HEIC files), the original is
// returned unchanged and the server's own checks decide.
export async function shrinkImage(
  file: File,
  { maxSide = 1600, targetBytes = 1024 * 1024 }: { maxSide?: number; targetBytes?: number } = {}
): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }

  const toJpeg = (side: number, quality: number) => {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return Promise.resolve(null);
    ctx.fillStyle = "#fff"; // transparent PNGs get a white background
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  };

  try {
    let side = maxSide;
    let best: Blob | null = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const quality = attempt < 3 ? 0.88 - attempt * 0.1 : 0.7;
      if (attempt >= 3) side = Math.round(side * 0.8);
      const blob = await toJpeg(side, quality);
      if (!blob) break;
      best = blob;
      if (blob.size <= targetBytes) break;
    }
    if (!best) return file;
    // Already small and fine as-is? Keep the original.
    return file.size <= targetBytes && file.size <= best.size ? file : best;
  } finally {
    bitmap.close();
  }
}
