import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { SkillCard } from "./SkillCard";

const deleteSkill = vi.fn();
vi.mock("../../../../lib/hooks/skills", () => ({
  useDeleteSkill: () => ({ mutate: deleteSkill, isPending: false }),
}));

afterEach(() => {
  cleanup();
  deleteSkill.mockReset();
});

const SKILL: Skill = {
  id: "sk1",
  name: "repo-conventions",
  description: "Team rules taken from the code",
  type: "convention",
  source: "extracted",
  body: "# rules",
  enabled: true,
  version: 3,
  evidence_files: null,
  agent_count: 2,
  attached_doc_paths: [],
};

function renderCard(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("SkillCard", () => {
  it("shows the current version and how many agents use the skill", () => {
    renderCard(<SkillCard skill={SKILL} />);
    expect(screen.getByText("v3")).toBeInTheDocument();
    expect(screen.getByText("2 agents")).toBeInTheDocument();
  });

  it("words the agent count for one and for none", () => {
    const { unmount } = renderCard(<SkillCard skill={{ ...SKILL, agent_count: 1 }} />);
    expect(screen.getByText("1 agent")).toBeInTheDocument();
    unmount();
    renderCard(<SkillCard skill={{ ...SKILL, agent_count: 0 }} />);
    expect(screen.getByText("not linked")).toBeInTheDocument();
  });

  it("asks in a modal before deleting; Cancel keeps the skill and does not open it", () => {
    const onClick = vi.fn();
    renderCard(<SkillCard skill={SKILL} onClick={onClick} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete skill" }));
    expect(screen.getByRole("dialog")).toHaveTextContent('"repo-conventions" will be permanently removed');
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteSkill).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("deletes after the modal is confirmed", () => {
    renderCard(<SkillCard skill={SKILL} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete skill" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleteSkill).toHaveBeenCalledWith("sk1");
  });
});
