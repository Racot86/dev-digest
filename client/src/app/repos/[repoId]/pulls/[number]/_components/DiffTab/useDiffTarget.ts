/* useDiffTarget — scrolls the Files changed tab to a deep-link target once.
   Line found → centred; line missing / null / file without patch → file header.
   Unknown file → nothing. Waits for the file card to exist with rAF retries
   (groups render only after the smart-diff response resolves). */
"use client";

import React from "react";
import type { DiffTarget } from "@/components/diff-viewer";

const MAX_FRAMES = 120;

function findFileEl(file: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>("[data-diff-file]");
  for (const el of all) if (el.dataset.diffFile === file) return el;
  return null;
}

export function useDiffTarget(target: DiffTarget | null | undefined, ready: boolean): void {
  const handled = React.useRef<string | null>(null);
  const file = target?.file;
  const line = target?.line ?? null;

  React.useEffect(() => {
    if (!file || !ready) return;
    const key = `${file}:${line ?? ""}`;
    if (handled.current === key) return;

    let frame = 0;
    let raf = 0;
    const attempt = () => {
      const fileEl = findFileEl(file);
      if (fileEl) {
        handled.current = key;
        const lineEl =
          line !== null ? fileEl.querySelector<HTMLElement>(`[data-diff-line="${line}"]`) : null;
        if (lineEl) lineEl.scrollIntoView({ block: "center" });
        else fileEl.scrollIntoView({ block: "start" });
        return;
      }
      if (++frame < MAX_FRAMES) raf = requestAnimationFrame(attempt);
    };
    attempt();
    return () => cancelAnimationFrame(raf);
  }, [file, line, ready]);
}
