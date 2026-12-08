import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { RunHistoryTable } from "./RunHistoryTable";
import { renderIntl, mkRun } from "../testUtils";

afterEach(cleanup);

describe("RunHistoryTable", () => {
  it("enables Compare only at exactly two selected and opens a run on row click", () => {
    const onCompare = vi.fn();
    const onOpen = vi.fn();
    const runs = [mkRun({ id: "r1" }), mkRun({ id: "r2", prompt_version: "v6" })];
    const { rerender } = renderIntl(
      <RunHistoryTable runs={runs} selected={["r1"]} onToggle={vi.fn()} onCompare={onCompare} onOpen={onOpen} hasMore onLoadMore={vi.fn()} />,
    );
    // Contract: Compare needs exactly 2 selections.
    expect(screen.getByRole("button", { name: "Compare" })).toBeDisabled();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByRole("checkbox", { name: /Select run v7/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load more" })).toBeInTheDocument();
    fireEvent.click(screen.getAllByText("$0.23", { selector: "td" })[0]!);
    expect(onOpen).toHaveBeenCalledWith("r1");
    cleanup();
    renderIntl(<RunHistoryTable runs={runs} selected={["r1", "r2"]} onToggle={vi.fn()} onCompare={onCompare} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(onCompare).toHaveBeenCalled();
    void rerender;
  });
});
