import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFile, SmartDiffRole } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import type { DiffGroupView } from "../DiffTab/helpers";
import { SmartDiffGroup } from "./SmartDiffGroup";

afterEach(cleanup);

const file = (path: string) => ({ path, additions: 1, deletions: 0, patch: null }) as PrFile;
const group = (role: SmartDiffRole, withFindings = 0): DiffGroupView => ({
  role,
  files: [file(`${role}/a.ts`), file(`${role}/b.ts`)],
  filesWithFindings: withFindings,
});

function renderGroup(g: DiffGroupView, reviewed = true) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
      <SmartDiffGroup group={g} reviewed={reviewed} stickyTop={0} />
    </NextIntlClientProvider>,
  );
}

describe("SmartDiffGroup", () => {
  it("shows label and file count; docs/boilerplate start collapsed, others open; click toggles", () => {
    renderGroup(group("core"));
    expect(screen.getByText("Core")).toBeInTheDocument();
    expect(screen.getByText("2 files")).toBeInTheDocument();
    expect(screen.getByText("core/a.ts")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { expanded: true }));
    expect(screen.queryByText("core/a.ts")).not.toBeInTheDocument();
    cleanup();

    for (const role of ["tests", "wiring"] as const) {
      renderGroup(group(role));
      expect(screen.getByText(`${role}/a.ts`)).toBeInTheDocument();
      cleanup();
    }
    for (const role of ["docs", "boilerplate"] as const) {
      renderGroup(group(role));
      expect(screen.queryByText(`${role}/a.ts`)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button"));
      expect(screen.getByText(`${role}/a.ts`)).toBeInTheDocument();
      cleanup();
    }
  });

  it("shows the findings counter before the file count, only when reviewed and > 0", () => {
    renderGroup(group("core", 2));
    const counter = screen.getByTestId("group-finding-count");
    expect(counter).toHaveTextContent("2");
    expect(counter).toHaveAttribute("title", "2 files with findings");
    const count = screen.getByText("2 files");
    expect(counter.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();

    renderGroup(group("core", 2), false);
    expect(screen.queryByTestId("group-finding-count")).not.toBeInTheDocument();
    cleanup();

    renderGroup(group("core", 0));
    expect(screen.queryByTestId("group-finding-count")).not.toBeInTheDocument();
  });
});
