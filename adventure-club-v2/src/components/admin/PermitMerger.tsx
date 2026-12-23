"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, FileStack, FileText, Plus, X } from "lucide-react";

import styles from "./BookingManager.module.scss";

type Item = { id: string; file: File };

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// Adds permit PDFs (or photos of permits), lets you put them in order, and
// merges them into one PDF — all in the browser, nothing is uploaded.
export default function PermitMerger({ trekTitle }: { trekTitle?: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [merging, setMerging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function addFiles(files: FileList | null) {
    if (!files) return;
    setError(null);
    const added = Array.from(files)
      .filter((f) => f.type === "application/pdf" || /^image\/(jpeg|png)$/.test(f.type) || /\.pdf$/i.test(f.name))
      .map((file) => ({ id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`, file }));
    if (added.length < files.length) setError("Only PDF, JPG and PNG files can be added.");
    setItems((prev) => [...prev, ...added]);
  }

  function move(index: number, by: number) {
    setItems((prev) => {
      const next = [...prev];
      const [it] = next.splice(index, 1);
      next.splice(index + by, 0, it);
      return next;
    });
  }

  async function merge() {
    setMerging(true);
    setError(null);
    try {
      const { PDFDocument } = await import("pdf-lib");
      const out = await PDFDocument.create();

      for (const { file } of items) {
        const bytes = await file.arrayBuffer();
        if (file.type.startsWith("image/")) {
          const img = file.type === "image/png" ? await out.embedPng(bytes) : await out.embedJpg(bytes);
          // Fit the photo on an A4 page.
          const page = out.addPage([595.28, 841.89]);
          const scale = Math.min(555 / img.width, 800 / img.height, 1);
          const w = img.width * scale;
          const h = img.height * scale;
          page.drawImage(img, { x: (595.28 - w) / 2, y: (841.89 - h) / 2, width: w, height: h });
          continue;
        }
        let src;
        try {
          src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        } catch {
          throw new Error(`Couldn't read "${file.name}". Is it a real PDF?`);
        }
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      }

      const data = await out.save();
      const blob = new Blob([data as BlobPart], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const name = (trekTitle || "Trek").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "");
      a.href = url;
      a.download = `${name}_Permits.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't merge the files.");
    } finally {
      setMerging(false);
    }
  }

  const total = items.reduce((n, it) => n + it.file.size, 0);

  return (
    <section className={styles.permitMerger}>
      <div className={styles.permitMergerHead}>
        <div>
          <h3>
            <FileStack size={16} /> Merge permit PDFs
          </h3>
          <p>Add every permit, put them in order, and download them as one PDF. Files stay on this device.</p>
        </div>
        <div className={styles.permitMergerActions}>
          <button type="button" className={styles.moveButton} onClick={() => inputRef.current?.click()}>
            <Plus size={13} /> Add PDFs
          </button>
          {items.length > 0 && (
            <button type="button" className={styles.moveButton} onClick={() => setItems([])}>
              Clear
            </button>
          )}
          <button
            type="button"
            className={styles.mergeButton}
            disabled={items.length === 0 || merging}
            onClick={merge}
          >
            {merging ? "Merging..." : `Merge & download${items.length ? ` (${items.length})` : ""}`}
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {error && <p className={styles.permitMergerError}>{error}</p>}

      {items.length > 0 && (
        <ol
          className={styles.permitList}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            addFiles(e.dataTransfer.files);
          }}
        >
          {items.map((it, i) => (
            <li key={it.id}>
              <span className={styles.permitIndex}>{i + 1}</span>
              <FileText size={14} />
              <span className={styles.permitName}>{it.file.name}</span>
              <span className={styles.muted}>{formatSize(it.file.size)}</span>
              <button type="button" className={styles.copyButton} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                <ArrowUp size={13} />
              </button>
              <button type="button" className={styles.copyButton} disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                <ArrowDown size={13} />
              </button>
              <button type="button" className={styles.copyButton} onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))} aria-label="Remove">
                <X size={13} />
              </button>
            </li>
          ))}
          <li className={styles.permitTotal}>{formatSize(total)} in all</li>
        </ol>
      )}
    </section>
  );
}
