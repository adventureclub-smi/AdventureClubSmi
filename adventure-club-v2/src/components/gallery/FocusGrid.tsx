"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./FocusGrid.module.scss";

export type FocusGridItem = {
  src: string;
  alt?: string;
  /** Play `src` as a muted, looping video instead of an image. */
  video?: boolean;
  /** Shown while a video loads. */
  poster?: string;
  title?: string;
  credit?: string;
  href?: string;
};

type Props = {
  items: FocusGridItem[];
  /** Columns and rows on screen when the grid is even. */
  columns?: number;
  rows?: number;
  /** How much the column and row under the pointer grow: 0 keeps the grid even. */
  strength?: number;
  /** How wide the lens is, in tiles. */
  reach?: number;
  /** How quickly the grid follows the pointer, 0 to 1. */
  ease?: number;
  /** A slow, steady pan, in tiles per second. */
  drift?: number;
  /** Pan with the mouse wheel and trackpad (the wheel then stays inside the grid). */
  wheel?: boolean;
  /** Space between tiles, in pixels. */
  gap?: number;
  onSelect?: (item: FocusGridItem, index: number) => void;
  label?: string;
  className?: string;
};

const ROOT_2PI = Math.sqrt(2 * Math.PI);

/** The error function (Abramowitz and Stegun 7.1.26, accurate to 1.5e-7). */
function erf(x: number) {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

/**
 * One axis of the lens. An even grid of `n` tracks is stretched by a bump of density centred on `c`: the
 * tracks near it grow, the others shrink, and together they still fill `size`. Returns where any grid line
 * `u` (in tracks, fractional and beyond the screen too) lands, in pixels.
 */
function axis(n: number, c: number, strength: number, reach: number, size: number) {
  const bump = (u: number) => strength * reach * ROOT_2PI * 0.5 * (1 + erf((u - c) / (reach * Math.SQRT2)));
  const start = bump(0);
  const total = n + bump(n) - start;
  return (u: number) => ((u + bump(u) - start) / total) * size;
}

/** Where to centre the lens so its middle lands right under the pointer at `px` (found by halving). */
function centreFor(px: number, n: number, strength: number, reach: number, size: number) {
  let lo = 0;
  let hi = n;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (axis(n, mid, strength, reach, size)(mid) < px) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * A full-screen grid of tiles with no gutters, seen through a lens: the column and row under the pointer
 * widen and grow while the rest give way, every tile easing to its new size. Drag, throw or scroll it and it
 * pans forever in any direction, the tiles wrapping around. Hovering a tile shows its title and credit.
 */
export function FocusGrid({
  items,
  columns = 6,
  rows = 4,
  strength = 3,
  reach = 0.8,
  ease = 0.1,
  drift = 0,
  wheel = true,
  gap = 0,
  onSelect,
  label = "Gallery",
  className,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const tiles = useRef<(HTMLDivElement | null)[]>([]);
  const caption = useRef<HTMLDivElement>(null);
  const settings = useRef({ items, strength, reach, ease, drift, wheel, gap, onSelect });
  const [reduced, setReduced] = useState(false);

  // The loop reads the latest props without restarting.
  useEffect(() => {
    settings.current = { items, strength, reach, ease, drift, wheel, gap, onSelect };
  });

  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // One spare track on each side and one in hand, so tiles only change picture while off screen.
  const cols = columns + 3;
  const rowCount = rows + 3;
  const slots = useMemo(() => Array.from({ length: cols * rowCount }, (_, i) => i), [cols, rowCount]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;

    const coarse = matchMedia("(pointer: coarse)").matches;
    const shown = new Array<number>(slots.length).fill(-1);
    const state = {
      w: el.clientWidth,
      h: el.clientHeight,
      ox: 0, // pan, in tracks: shown, and where it's heading
      oy: 0,
      tox: 0,
      toy: 0,
      vx: 0, // throw speed, tracks per second
      vy: 0,
      cx: columns / 2, // lens centre, in tracks
      cy: rows / 2,
      tcx: columns / 2,
      tcy: rows / 2,
      s: 0, // lens strength, grows in on load
      px: -1, // pointer, in pixels; -1 when outside
      py: -1,
      drag: null as null | { x: number; y: number; ox: number; oy: number; t: number; moved: boolean },
      hover: -1,
      visible: true,
      dirty: true,
    };

    /*
     * Everything moves by transform alone, so no frame ever triggers layout or resizes a picture: each tile
     * keeps the size of an even cell and is scaled to its lens size, and its picture keeps one size (big
     * enough to cover the largest tile) and is counter-scaled to cover the tile without stretching.
     */
    const aspects = new Map<string, number>(); // width / height, by src
    const media = (slot: number) => {
      const tile = tiles.current[slot];
      if (!tile) return null;
      const img = tile.querySelector("img")!;
      return img.hidden ? tile.querySelector("video")! : img;
    };
    const size = { bw: 0, bh: 0, mw: 0, mh: 0 }; // the even cell, and the largest tile
    const mediaSize = slots.map(() => ({ w: 0, h: 0, a: 1 }));
    const rects = slots.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
    // Sizes a slot's picture to cover the largest tile at its own aspect ratio.
    const fit = (slot: number) => {
      const m = media(slot);
      const ms = mediaSize[slot];
      if (!m || !size.mw) return;
      const w = ms.a > size.mw / size.mh ? size.mh * ms.a : size.mw;
      const h = w / ms.a;
      if (Math.abs(w - ms.w) < 0.5 && Math.abs(h - ms.h) < 0.5) return;
      ms.w = w;
      ms.h = h;
      m.style.width = `${w}px`;
      m.style.height = `${h}px`;
    };
    const learn = (src: string, a: number, slot: number) => {
      if (!a || !isFinite(a)) return;
      aspects.set(src, a);
      mediaSize[slot].a = a;
      fit(slot);
      state.dirty = true;
    };

    // Warm the cache and learn each picture's shape, so a tile that wraps round is right at once.
    for (const it of settings.current.items) {
      if (it.video) continue;
      const im = new Image();
      im.onload = () => aspects.set(it.src, im.naturalWidth / im.naturalHeight);
      im.src = it.src;
    }

    const show = (slot: number, index: number) => {
      const tile = tiles.current[slot];
      if (!tile) return;
      const it = settings.current.items[index];
      const img = tile.querySelector("img")!;
      const vid = tile.querySelector("video")!;
      if (it.video) {
        img.hidden = true;
        vid.hidden = false;
        vid.poster = it.poster ?? "";
        vid.src = it.src;
        vid.onloadedmetadata = () => learn(it.src, vid.videoWidth / vid.videoHeight, slot);
        vid.play().catch(() => {});
      } else {
        vid.hidden = true;
        vid.removeAttribute("src");
        img.hidden = false;
        img.onload = () => {
          img.style.opacity = "1";
          learn(it.src, img.naturalWidth / img.naturalHeight, slot);
        };
        img.src = it.src;
      }
      const ms = mediaSize[slot];
      ms.a = aspects.get(it.src) ?? ms.a;
      ms.w = ms.h = 0;
      fit(slot);
      tile.style.cursor = it.href || settings.current.onSelect ? "pointer" : "";
    };

    // The one caption, moved to the corner of the tile under the pointer.
    const cap = caption.current!;
    const capCard = cap.firstElementChild!.firstElementChild as HTMLElement;
    const [capTitle, capCredit] = capCard.querySelectorAll("span");
    let capSlot = -1;

    // Which item sits at column k, row j of the endless grid: each row starts further along, so a
    // picture doesn't repeat near itself.
    const itemAt = (k: number, j: number) => mod(k + j * cols, settings.current.items.length);

    let last = performance.now();
    let frame = 0;

    // Only run while on screen and, with reduced motion, only for a moment after an input, so nothing spins idle.
    const watched = el;
    let running = false;
    let onScreen = true;
    let quiet = performance.now() + 1500;
    const wake = () => {
      quiet = performance.now() + 1500;
      if (running || !onScreen) return;
      running = true;
      frame = requestAnimationFrame(tick);
    };
    const watch = new IntersectionObserver(
      ([e]) => {
        onScreen = e.isIntersecting;
        wake();
      },
      { rootMargin: "100px" },
    );
    watch.observe(watched);
    watched.addEventListener("pointermove", wake, { passive: true });
    watched.addEventListener("pointerdown", wake, { passive: true });
    watched.addEventListener("wheel", wake, { passive: true });
    addEventListener("scroll", wake, { passive: true });
    addEventListener("resize", wake);
    const tick = (now: number) => {
      if (!onScreen || (reduced && now > quiet)) {
        running = false;
        return;
      }
      frame = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (!state.visible || !settings.current.items.length) return;
      const { strength, reach, ease, drift, gap } = settings.current;
      const lerp = (rate: number) => (reduced ? 1 : 1 - Math.pow(1 - rate, dt * 60));

      // Pan: thrown speed fades out, drift carries on.
      if (!state.drag) {
        state.tox += (state.vx + (reduced ? 0 : drift)) * dt;
        state.toy += state.vy * dt;
        const friction = Math.exp(-dt * 3.2);
        state.vx = reduced ? 0 : state.vx * friction;
        state.vy = reduced ? 0 : state.vy * friction;
      }
      const pan = lerp(state.drag ? 0.4 : 0.16);
      state.ox += (state.tox - state.ox) * pan;
      state.oy += (state.toy - state.oy) * pan;

      // Lens: follows the pointer; rests in the middle on touch screens, for the keyboard and when the
      // pointer leaves.
      const inside = state.px >= 0 && !coarse;
      state.tcx = inside ? centreFor(state.px, columns, strength, reach, state.w) : columns / 2;
      state.tcy = inside ? centreFor(state.py, rows, strength, reach, state.h) : rows / 2;
      const k = lerp(ease);
      state.cx += (state.tcx - state.cx) * k;
      state.cy += (state.tcy - state.cy) * k;
      state.s += (strength - state.s) * lerp(ease * 0.5);

      const still =
        Math.abs(state.tox - state.ox) < 1e-4 &&
        Math.abs(state.toy - state.oy) < 1e-4 &&
        Math.abs(state.tcx - state.cx) < 1e-4 &&
        Math.abs(state.tcy - state.cy) < 1e-4 &&
        Math.abs(strength - state.s) < 1e-4 &&
        !state.vx &&
        !state.vy &&
        !(drift && !reduced);
      if (still && !state.dirty) return;
      state.dirty = false;

      // The even cell (each tile's real size) and the largest tile the lens can make.
      const bw = state.w / columns;
      const bh = state.h / rows;
      const X1 = axis(columns, columns / 2, Math.max(strength, state.s), reach, state.w);
      const Y1 = axis(rows, rows / 2, Math.max(strength, state.s), reach, state.h);
      const mw = Math.max(bw, X1(columns / 2 + 0.5) - X1(columns / 2 - 0.5)) * 1.05;
      const mh = Math.max(bh, Y1(rows / 2 + 0.5) - Y1(rows / 2 - 0.5)) * 1.05;
      if (bw !== size.bw || bh !== size.bh) {
        size.bw = bw;
        size.bh = bh;
        for (const t of tiles.current) {
          if (!t) continue;
          t.style.width = `${bw}px`;
          t.style.height = `${bh}px`;
        }
      }
      // Re-size the pictures only when the largest tile changes by a good margin (a setting or the window).
      if (Math.abs(mw - size.mw) > size.mw * 0.08 || Math.abs(mh - size.mh) > size.mh * 0.08) {
        size.mw = mw;
        size.mh = mh;
        for (const s of slots) fit(s);
      }

      const X = axis(columns, state.cx, state.s, reach, state.w);
      const Y = axis(rows, state.cy, state.s, reach, state.h);
      const k0 = Math.floor(state.ox) - 1;
      const j0 = Math.floor(state.oy) - 1;
      let hover = -1;

      for (let a = 0; a < cols; a++) {
        const kc = k0 + a;
        const x0 = X(kc - state.ox);
        const x1 = X(kc + 1 - state.ox);
        const slotX = mod(kc, cols);
        for (let b = 0; b < rowCount; b++) {
          const jr = j0 + b;
          const y0 = Y(jr - state.oy);
          const y1 = Y(jr + 1 - state.oy);
          const slot = mod(jr, rowCount) * cols + slotX;
          const tile = tiles.current[slot];
          if (!tile) continue;
          const index = itemAt(kc, jr);
          if (shown[slot] !== index) {
            shown[slot] = index;
            show(slot, index);
          }
          // Half a pixel of overlap hides the seams between tiles.
          const seam = gap ? 0 : 0.5;
          const tx = x0 + gap / 2;
          const ty = y0 + gap / 2;
          const tw = Math.max(0.01, x1 - x0 - gap + seam);
          const th = Math.max(0.01, y1 - y0 - gap + seam);
          const sx = tw / bw;
          const sy = th / bh;
          tile.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${sx}, ${sy})`;
          const ms = mediaSize[slot];
          const m = media(slot);
          if (m && ms.w) {
            // Cover the tile from its middle, undoing the tile's own stretch.
            const cover = Math.max(tw / ms.w, th / ms.h);
            m.style.transform = `translate3d(${bw / 2}px, ${bh / 2}px, 0) scale(${cover / sx}, ${cover / sy}) translate3d(${-ms.w / 2}px, ${-ms.h / 2}px, 0)`;
          }
          const r = rects[slot];
          r.x = tx;
          r.y = ty;
          r.w = tw;
          r.h = th;
          if (state.px >= x0 && state.px < x1 && state.py >= y0 && state.py < y1) hover = slot;
        }
      }

      // The caption: fades in on the tile under the pointer, and out (where it was) when there's none.
      const over = state.drag?.moved || coarse ? -1 : hover;
      if (over !== state.hover) {
        state.hover = over;
        const it = over >= 0 ? settings.current.items[shown[over]] : null;
        capCard.removeAttribute("data-on");
        if (it && (it.title || it.credit)) {
          capTitle.textContent = it.title ?? "";
          capCredit.textContent = it.credit ?? "";
          capCard.style.maxWidth = `${Math.max(0, rects[over].w - 24)}px`;
          void capCard.offsetWidth; // restart the fade for the new tile
          capCard.setAttribute("data-on", "");
          capSlot = over;
        }
      }
      if (capSlot >= 0) {
        const r = rects[capSlot];
        cap.style.transform = `translate3d(${r.x + 12}px, ${r.y + r.h - 12}px, 0)`;
      }
    };
    wake();

    const cell = () => ({ w: state.w / columns, h: state.h / rows });

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      state.px = e.clientX - r.left;
      state.py = e.clientY - r.top;
      const d = state.drag;
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) > 6) d.moved = true;
      const prevX = state.tox;
      const prevY = state.toy;
      state.tox = d.ox - dx / cell().w;
      state.toy = d.oy - dy / cell().h;
      const dt = Math.max((e.timeStamp - d.t) / 1000, 1 / 240);
      d.t = e.timeStamp;
      // A smoothed speed, for the throw.
      state.vx = state.vx * 0.6 + ((state.tox - prevX) / dt) * 0.4;
      state.vy = state.vy * 0.6 + ((state.toy - prevY) / dt) * 0.4;
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      state.drag = { x: e.clientX, y: e.clientY, ox: state.tox, oy: state.toy, t: e.timeStamp, moved: false };
      state.vx = state.vy = 0;
      el.setPointerCapture(e.pointerId);
    };
    const onUp = (e: PointerEvent) => {
      const d = state.drag;
      state.drag = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      // Held still before letting go: no throw.
      if (e.timeStamp - (d?.t ?? 0) > 80) state.vx = state.vy = 0;
      if (coarse) state.px = state.py = -1;
      if (!d || d.moved) return;
      // A click (not a drag): open the tile under the pointer.
      const box = el.getBoundingClientRect();
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      const slot = rects.findIndex((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
      if (slot >= 0 && shown[slot] >= 0) open(shown[slot]);
    };
    const onLeave = () => {
      if (state.drag) return;
      state.px = state.py = -1;
    };
    const onWheel = (e: WheelEvent) => {
      if (!settings.current.wheel) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? state.h : 1;
      state.tox += (e.deltaX * unit) / cell().w;
      state.toy += (e.deltaY * unit) / cell().h;
    };
    const onKey = (e: KeyboardEvent) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (step) {
        e.preventDefault();
        state.px = state.py = -1;
        state.tox = Math.round(state.tox) + step[0];
        state.toy = Math.round(state.toy) + step[1];
        state.vx = state.vy = 0;
      } else if (e.key === "Enter") {
        // The tile in the middle of the screen.
        open(itemAt(Math.floor(state.tox + columns / 2), Math.floor(state.toy + rows / 2)));
      }
    };
    const open = (index: number) => {
      const it = settings.current.items[index];
      settings.current.onSelect?.(it, index);
      if (it.href) window.location.assign(it.href);
    };

    const ro = new ResizeObserver(() => {
      state.w = el.clientWidth;
      state.h = el.clientHeight;
      state.dirty = true;
    });
    ro.observe(el);
    const io = new IntersectionObserver(([entry]) => {
      state.visible = entry.isIntersecting;
      for (const v of el.querySelectorAll("video")) {
        if (v.hidden || !v.src) continue;
        if (entry.isIntersecting) v.play().catch(() => {});
        else v.pause();
      }
    });
    io.observe(el);

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      watched.removeEventListener("pointermove", wake);
      watched.removeEventListener("pointerdown", wake);
      watched.removeEventListener("wheel", wake);
      removeEventListener("scroll", wake);
      removeEventListener("resize", wake);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("keydown", onKey);
    };
  }, [columns, rows, cols, rowCount, slots, reduced]);

  return (
    <div
      ref={root}
      role="region"
      aria-roledescription="gallery"
      aria-label={`${label}. Drag or use the arrow keys to look around.`}
      tabIndex={0}
      data-lenis-prevent
      className={`${styles.root} ${className ?? ""}`}
    >
      {slots.map((slot) => (
        <div
          key={slot}
          ref={(node) => {
            tiles.current[slot] = node;
          }}
          aria-hidden="true"
          className={styles.tile}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- the loop sets and swaps the picture */}
          <img alt="" draggable={false} decoding="async" className={styles.media} />
          <video muted loop playsInline autoPlay preload="metadata" hidden className={`${styles.media} ${styles.video}`} />
        </div>
      ))}

      {/* The caption, outside the tiles so their scaling never stretches it. */}
      <div ref={caption} aria-hidden="true" className={styles.captionLayer}>
        <div className={styles.captionFlip}>
          <div className={styles.captionCard}>
            <span className={styles.captionTitle} />
            <span className={styles.captionCredit} />
          </div>
        </div>
      </div>

      {/* The same pictures as a plain list, for screen readers. */}
      <ul className={styles.srOnly}>
        {items.map((it, i) => (
          <li key={i}>
            {it.href ? <a href={it.href}>{it.title ?? it.alt}</a> : (it.title ?? it.alt)}
            {it.credit && `, ${it.credit}`}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default FocusGrid;
