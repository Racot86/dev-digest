"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { parsePeriod, type Period } from "../../lib/period";

/** Read and write the period in the URL, keeping the other parameters. */
export function usePeriodParams(): [Period, (next: Period) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  const setPeriod = (next: Period) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("period", next.period);
    sp.delete("from");
    sp.delete("to");
    if (next.period === "custom") {
      sp.set("from", next.from);
      sp.set("to", next.to);
    }
    router.replace(`${pathname}?${sp.toString()}`);
  };

  return [parsePeriod(search), setPeriod];
}
