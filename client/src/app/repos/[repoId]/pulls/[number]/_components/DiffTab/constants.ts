/** Constants for the Files changed tab (Smart Diff). */
import type { SmartDiffRole } from "@devdigest/shared";

type RoleLabelKey = "coreLabel" | "testsLabel" | "wiringLabel" | "docsLabel" | "boilerplateLabel";
type RoleDescKey = "coreDesc" | "testsDesc" | "wiringDesc" | "docsDesc" | "boilerplateDesc";

/** Role → key under `prReview.smartDiff`. `satisfies` makes a sixth role fail typecheck. */
export const ROLE_LABEL_KEY = {
  core: "coreLabel",
  tests: "testsLabel",
  wiring: "wiringLabel",
  docs: "docsLabel",
  boilerplate: "boilerplateLabel",
} satisfies Record<SmartDiffRole, RoleLabelKey>;

export const ROLE_DESC_KEY = {
  core: "coreDesc",
  tests: "testsDesc",
  wiring: "wiringDesc",
  docs: "docsDesc",
  boilerplate: "boilerplateDesc",
} satisfies Record<SmartDiffRole, RoleDescKey>;

/** Groups that start collapsed (everything else keeps the per-file auto-expand rule). */
export const COLLAPSED_BY_DEFAULT: ReadonlySet<SmartDiffRole> = new Set<SmartDiffRole>([
  "docs",
  "boilerplate",
]);
