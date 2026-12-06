"use client";

import { useCallback, useState } from "react";
import type { PrFile } from "@devdigest/shared";
import { isInPrDiff } from "./helpers";

/** Navigates to a diff location when the file is in the PR; otherwise flags it as missing. */
export function useOpenRef(files: readonly PrFile[], onOpenInDiff: (file: string, line: number | null) => void) {
  const [missing, setMissing] = useState(false);
  const open = useCallback(
    (file: string, line: number | null) => {
      if (isInPrDiff(files, file)) {
        setMissing(false);
        onOpenInDiff(file, line);
      } else {
        setMissing(true);
      }
    },
    [files, onOpenInDiff],
  );
  return { open, notInDiff: missing };
}
