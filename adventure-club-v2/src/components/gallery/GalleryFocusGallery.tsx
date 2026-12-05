"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Compass } from "lucide-react";

import type { GalleryPhoto } from "@/types/homepage";
import GalleryLightbox from "@/components/sections/GalleryLightbox";
import { FocusGrid, type FocusGridItem } from "./FocusGrid";
import styles from "./GalleryFocusGallery.module.scss";

// Fewer, bigger tracks on a narrow screen — the lens effect needs real
// room per tile to read, and a phone can't show six columns of anything.
function useGridDims() {
  const [dims, setDims] = useState({ columns: 6, rows: 4 });

  useEffect(() => {
    function update() {
      const w = window.innerWidth;
      if (w < 560) setDims({ columns: 2, rows: 5 });
      else if (w < 900) setDims({ columns: 3, rows: 4 });
      else setDims({ columns: 6, rows: 4 });
    }
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return dims;
}

export default function GalleryFocusGallery({ photos }: { photos: GalleryPhoto[] }) {
  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(photos.map((p) => p.category).filter((c): c is string => Boolean(c)))
    );
    return ["All", ...unique];
  }, [photos]);

  const [activeCategory, setActiveCategory] = useState("All");
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const { columns, rows } = useGridDims();

  const filtered = useMemo(() => {
    if (activeCategory === "All") return photos;
    return photos.filter((p) => p.category === activeCategory);
  }, [photos, activeCategory]);

  const items: FocusGridItem[] = useMemo(
    () =>
      filtered.map((photo) => ({
        src: photo.src,
        alt: photo.alt,
        title: photo.caption,
        credit: photo.category,
      })),
    [filtered]
  );

  if (photos.length === 0) {
    return (
      <section className={styles.section}>
        <div className={styles.empty}>
          <Compass size={30} />
          <h3>Photos Coming Soon</h3>
          <p>The gallery is being put together. Check back soon.</p>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <div className={styles.kicker}>Every frame</div>
        <h2>
          Chase the whole trip.<br />
          <span>One endless grid.</span>
        </h2>
        <p>Move your cursor across the grid, drag to pan, or scroll — click any photo to open it full size.</p>
      </div>

      {categories.length > 1 && (
        <div className={styles.tabs}>
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className={category === activeCategory ? styles.tabActive : styles.tab}
              onClick={() => setActiveCategory(category)}
            >
              {category}
            </button>
          ))}
        </div>
      )}

      <div className={styles.stage}>
        <FocusGrid
          key={activeCategory}
          items={items}
          columns={columns}
          rows={rows}
          className={styles.grid}
          label="Trip gallery"
          onSelect={(_item, index) => setOpenIndex(index)}
        />
        <span className={styles.hint}>Drag or scroll to pan ↔</span>
      </div>

      <AnimatePresence>
        {openIndex !== null && (
          <GalleryLightbox
            items={filtered}
            index={openIndex}
            onClose={() => setOpenIndex(null)}
            onNavigate={setOpenIndex}
          />
        )}
      </AnimatePresence>
    </section>
  );
}
