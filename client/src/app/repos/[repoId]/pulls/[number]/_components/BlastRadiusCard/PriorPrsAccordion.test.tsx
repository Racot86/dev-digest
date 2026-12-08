import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/blast.json";
import { PriorPrsAccordion } from "./PriorPrsAccordion";

afterEach(cleanup);

const ITEM = {
  pr_number: 42,
  title: "Refactor fmt",
  merged_at: "2026-03-05T10:00:00Z",
  author: "ada",
  files_overlap: ["src/fmt.ts"],
  notes: "Touched the same helper",
};

function renderAcc(props: { items: (typeof ITEM)[]; loading?: boolean }) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ blast: messages }}>
      <PriorPrsAccordion items={props.items} loading={props.loading ?? false} repoFullName="o/r" />
    </NextIntlClientProvider>,
  );
}

describe("PriorPrsAccordion", () => {
  it("is collapsed with a count, then shows one row per prior PR", () => {
    renderAcc({ items: [ITEM] });
    const header = screen.getByRole("button", { name: /Prior PRs touching these files/ });
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(header).toHaveTextContent("1");
    expect(screen.queryByText("Refactor fmt")).not.toBeInTheDocument();

    fireEvent.click(header);
    const link = screen.getByRole("link", { name: "#42" });
    expect(link).toHaveAttribute("href", "https://github.com/o/r/pull/42");
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText("Refactor fmt")).toBeInTheDocument();
    expect(screen.getByText("by ada")).toBeInTheDocument();
    expect(screen.getByText("merged Mar 5, 2026")).toBeInTheDocument();
    expect(screen.getByText("Touched the same helper")).toBeInTheDocument();
    expect(screen.getByText("src/fmt.ts")).toBeInTheDocument();
  });

  it("shows a single muted line when there is nothing (also the error case)", () => {
    renderAcc({ items: [] });
    fireEvent.click(screen.getByRole("button", { name: /Prior PRs/ }));
    expect(screen.getByText("No prior PRs found.")).toBeInTheDocument();
  });
});
