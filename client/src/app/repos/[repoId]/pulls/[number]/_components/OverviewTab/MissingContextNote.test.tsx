import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/prReview.json";
import { MissingContextNote } from "./MissingContextNote";

function renderNote(items: Parameters<typeof MissingContextNote>[0]["items"]) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <MissingContextNote items={items} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("MissingContextNote", () => {
  it("renders nothing when every reference loaded", () => {
    const { container } = renderNote([]);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists each reference that could not be loaded with its reason", () => {
    renderNote([
      { source: "docs/plans/gone.md", reason: "not_found" },
      { source: "https://github.com/o/r/issues/7", reason: "unavailable" },
    ]);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent(messages.intent.missingContext.label);
    expect(note).toHaveTextContent("docs/plans/gone.md");
    expect(note).toHaveTextContent(messages.intent.missingContext.reason.not_found);
    expect(note).toHaveTextContent("https://github.com/o/r/issues/7");
    expect(note).toHaveTextContent(messages.intent.missingContext.reason.unavailable);
  });
});
