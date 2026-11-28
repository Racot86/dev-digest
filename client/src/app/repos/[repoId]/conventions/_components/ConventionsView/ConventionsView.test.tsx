import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/conventions.json";

const state = vi.hoisted(() => ({
  list: [] as unknown[],
  extract: vi.fn(),
  update: vi.fn(),
  draft: vi.fn(),
  create: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ repoId: "repo-1" }),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/repo-not-found", () => ({ RepoNotFound: () => <div>no repo</div> }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { id: "repo-1", full_name: "acme/api", default_branch: "main" } }),
  useRepoNotFound: () => false,
}));
vi.mock("@/lib/hooks/conventions", () => ({
  useConventions: () => ({ data: state.list, isLoading: false, isError: false, refetch: vi.fn() }),
  useExtractConventions: () => ({ mutate: state.extract, isPending: false, isError: false }),
  useUpdateConvention: () => ({ mutate: state.update, isPending: false, isError: false }),
  useConventionSkillDraft: () => ({ mutate: state.draft, isPending: false, error: null }),
  useCreateConventionSkill: () => ({ mutate: state.create, isPending: false, error: null }),
}));

import { ConventionsView } from "./ConventionsView";

const candidate = (over: Partial<ConventionCandidate>): ConventionCandidate => ({
  id: "c1",
  rule: "Throw AppError subclasses.",
  evidence_path: "src/errors.ts",
  evidence_snippet: "export class NotFoundError extends AppError {",
  confidence: 0.9,
  accepted: false,
  status: "pending",
  evidence_start_line: 3,
  evidence_end_line: 5,
  ...over,
});

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ conventions: messages }}>
      <ConventionsView />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  state.list = [];
  for (const fn of [state.extract, state.update, state.draft, state.create]) fn.mockReset();
});
afterEach(cleanup);

describe("ConventionsView", () => {
  it("shows the empty state before the first scan and starts the extraction", () => {
    renderView();
    expect(screen.getByText("No conventions extracted yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Run extraction" }));
    expect(state.extract).toHaveBeenCalledTimes(1);
  });

  it("renders a candidate with rule, confidence and a GitHub evidence link", () => {
    state.list = [candidate({})];
    renderView();
    expect(screen.getByText("Throw AppError subclasses.")).toBeTruthy();
    expect(screen.getByText(/Confidence 90%/)).toBeTruthy();
    const link = screen.getByRole("link", { name: /src\/errors\.ts:3-5/ });
    expect(link.getAttribute("href")).toBe("https://github.com/acme/api/blob/main/src/errors.ts#L3-L5");
    expect(screen.getByRole("button", { name: "Re-scan" })).toBeTruthy();
  });

  it("accept / reject / edit call the update mutation", () => {
    state.list = [candidate({})];
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(state.update).toHaveBeenLastCalledWith({ id: "c1", patch: { status: "accepted" } });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(state.update).toHaveBeenLastCalledWith({ id: "c1", patch: { status: "rejected" } });

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Convention rule"), { target: { value: "Never throw bare Error." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(state.update).toHaveBeenLastCalledWith({ id: "c1", patch: { rule: "Never throw bare Error." } });
  });

  it("pressing the active decision again clears it", () => {
    state.list = [candidate({ status: "accepted", accepted: true })];
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(state.update).toHaveBeenLastCalledWith({ id: "c1", patch: { status: "pending" } });
  });

  it("the skill button is disabled until something is accepted", () => {
    state.list = [candidate({}), candidate({ id: "c2", rule: "Rejected rule.", status: "rejected" })];
    renderView();
    const btn = screen.getByRole("button", { name: /Create skill from 0 accepted conventions/ });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
  });

  it("the modal offers only accepted conventions and saves the edited draft", () => {
    state.list = [
      candidate({ id: "a", rule: "Accepted one.", status: "accepted", accepted: true }),
      candidate({ id: "b", rule: "Accepted two.", status: "accepted", accepted: true }),
      candidate({ id: "r", rule: "Rejected rule.", status: "rejected" }),
    ];
    state.draft.mockImplementation((ids: string[], opts: { onSuccess: (d: unknown) => void }) =>
      opts.onSuccess({ name: "repo-conventions", description: "Use when reviewing.", body: `draft:${ids.join(",")}`, convention_ids: ids }),
    );
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /Create skill from 2 accepted conventions/ }));

    const dialog = screen.getByRole("dialog");
    expect(state.draft).toHaveBeenCalledWith(["a", "b"], expect.anything());
    expect(within(dialog).getByText("Accepted one.")).toBeTruthy();
    expect(within(dialog).queryByText("Rejected rule.")).toBeNull();

    // narrowing the selection rebuilds the (untouched) draft → several skills are possible
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Accepted two." }));
    expect(state.draft).toHaveBeenLastCalledWith(["a"], expect.anything());

    const body = within(dialog).getByDisplayValue("draft:a");
    fireEvent.change(body, { target: { value: "edited body" } });

    // a hand-edited body is not regenerated by a later selection change
    const calls = state.draft.mock.calls.length;
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Accepted two." }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Accepted two." }));
    expect(state.draft.mock.calls.length).toBe(calls);
    expect(within(dialog).getByDisplayValue("edited body")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "api-conventions" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create skill" }));
    expect(state.create).toHaveBeenCalledWith(
      { name: "api-conventions", description: "Use when reviewing.", body: "edited body", convention_ids: ["a"] },
      expect.anything(),
    );
  });
});
