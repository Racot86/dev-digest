import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { BlastRadius } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/blast.json";
import { BlastRadiusView } from "./BlastRadiusView";

afterEach(cleanup);

const DATA: BlastRadius = {
  changed_symbols: [
    { name: "fmt", file: "src/fmt.ts", kind: "function" },
    { name: "parse", file: "src/parse.ts", kind: "function" },
  ],
  downstream: [
    {
      symbol: "fmt",
      file: "src/fmt.ts",
      callers: [{ name: "list", file: "src/x.ts", line: 12 }],
      endpoints_affected: ["GET /api/items"],
      crons_affected: ["nightly-sync"],
    },
    {
      symbol: "parse",
      file: "src/parse.ts",
      callers: [{ name: "load", file: "src/y.ts", line: 7 }],
      endpoints_affected: [],
      crons_affected: [],
    },
  ],
  summary: "",
  stats: { symbols: 2, callers: 2, endpoints: 1, crons: 1 },
  limits: { max_callers_per_symbol: 7, bfs_depth: 2 },
  degraded: false,
};

function renderView(data: BlastRadius, props: { onResync?: () => void; resyncPending?: boolean } = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ blast: messages }}>
      <BlastRadiusView
        data={data}
        repoFullName="o/r"
        headSha="sha1"
        onResync={props.onResync ?? vi.fn()}
        resyncPending={props.resyncPending ?? false}
        resyncError={false}
      />
    </NextIntlClientProvider>,
  );
}

describe("BlastRadiusView", () => {
  it("shows stats, first symbol expanded, links and separate chip groups", () => {
    renderView(DATA);
    expect(screen.getByText("symbols")).toBeInTheDocument();
    expect(screen.getByText("cron")).toBeInTheDocument();

    const toggles = screen.getAllByRole("button");
    expect(toggles[0]).toHaveAttribute("aria-expanded", "true");
    expect(toggles[1]).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("fmt()")).toBeInTheDocument();

    const link = screen.getByRole("link", { name: "src/x.ts:12" });
    expect(link).toHaveAttribute("href", "https://github.com/o/r/blob/sha1/src/x.ts#L12");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));

    expect(within(screen.getByRole("group", { name: "Endpoints" })).getByText("GET /api/items")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Cron jobs" })).getByText("nightly-sync")).toBeInTheDocument();

    expect(screen.queryByText("src/y.ts:7")).not.toBeInTheDocument();
    fireEvent.click(toggles[1]!);
    expect(screen.getByText("src/y.ts:7")).toBeInTheDocument();
    expect(screen.getByText("Up to 7 callers per symbol")).toBeInTheDocument();
  });

  it("shows the no-callers text and no degraded badge", () => {
    renderView({ ...DATA, downstream: [], stats: { symbols: 1, callers: 0, endpoints: 0, crons: 0 } });
    expect(screen.getByText(/no downstream callers found/)).toBeInTheDocument();
    expect(screen.queryByText("Index incomplete")).not.toBeInTheDocument();
  });

  it("shows a degraded badge with the reason and re-syncs on click", () => {
    const onResync = vi.fn();
    const degraded = { ...DATA, degraded: true, reason: "index_partial" as const };
    const { rerender } = renderView(degraded, { onResync });
    expect(screen.getByText("Index incomplete")).toBeInTheDocument();
    expect(screen.getByText("Index is partial")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Re-sync index" }));
    expect(onResync).toHaveBeenCalledTimes(1);

    rerender(
      <NextIntlClientProvider locale="en" messages={{ blast: messages }}>
        <BlastRadiusView data={degraded} repoFullName="o/r" headSha="sha1" onResync={onResync} resyncPending resyncError={false} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("button", { name: "Re-syncing…" })).toBeDisabled();
  });
});
