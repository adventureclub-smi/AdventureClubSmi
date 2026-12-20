"use client";

import { useRef, useState } from "react";
import { Camera, AlertTriangle, CheckCircle2 } from "lucide-react";
import styles from "./PassportPhoto.module.scss";

// Passport-size photo for trek permits: the forest department now asks for
// one per person. Kept separate from the government ID card above it.
export default function PassportPhoto({
  photoUrl,
  onUpdated,
}: {
  photoUrl: string | null;
  onUpdated: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(photoUrl || "");
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState("");

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setStatus("Please choose a photo (JPG or PNG).");
      return;
    }

    const previous = preview;
    setPreview(URL.createObjectURL(file));
    setUploading(true);
    setStatus("");

    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/profile/passport-photo", { method: "POST", body: form });
      const data = await res.json();

      if (!res.ok) {
        setPreview(previous);
        setStatus(data.message || "Couldn't upload the photo.");
        return;
      }

      setPreview(data.passportPhotoUrl);
      setStatus("Passport photo saved.");
      onUpdated(data.passportPhotoUrl);
    } catch {
      setPreview(previous);
      setStatus("Something went wrong. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className={styles.card}>
      <h2>
        <Camera size={18} /> Passport-size photo
      </h2>

      <p className={styles.important}>
        <AlertTriangle size={14} />
        The forest department now needs a passport-size photo of everyone
        going on a trek. Needed for booking permits.
      </p>

      <div className={styles.body}>
        <button
          type="button"
          className={styles.frame}
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          aria-label={preview ? "Change passport photo" : "Upload passport photo"}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Your passport-size photo" />
          ) : (
            <span className={styles.placeholder}>
              <Camera size={26} />
              Tap to upload
            </span>
          )}
        </button>

        <div className={styles.side}>
          {photoUrl && !uploading && (
            <p className={styles.done}>
              <CheckCircle2 size={15} /> Photo uploaded
            </p>
          )}

          <ul className={styles.tips}>
            <li>Plain white or light background</li>
            <li>Face straight to the camera, fully visible</li>
            <li>No sunglasses, cap or filters</li>
            <li>Recent and clear (a scan of a printed one is fine)</li>
          </ul>

          <button
            type="button"
            className={styles.uploadButton}
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? "Uploading..." : preview ? "Change photo" : "Upload photo"}
          </button>
        </div>
      </div>

      <input ref={inputRef} hidden type="file" accept="image/*" onChange={handleFile} />

      {status && <p className={styles.status}>{status}</p>}
    </section>
  );
}
