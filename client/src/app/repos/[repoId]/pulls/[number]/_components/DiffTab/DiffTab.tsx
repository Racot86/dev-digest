/* DiffTab — "Files changed": files grouped by role (smart order) or in GitHub
   order, with the latest review's findings rendered inside the diff. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFindingApi, type DiffTarget } from "@/components/diff-viewer";
import {
  usePrComments,
  useCreatePrComment,
  usePrReviews,
  useSmartDiff,
  useFindingAction,
} from "@/lib/hooks/reviews";
import { notify } from "@/lib/toast";
import type { PrFile } from "@devdigest/shared";
import { FindingCardEval } from "../FindingCard";
import { SmartDiffGroup } from "../SmartDiffGroup";
import { OrderToggle, type DiffOrder } from "./OrderToggle";
import { groupFiles, hasReview, latestReviewFindings } from "./helpers";
import { useDiffTarget } from "./useDiffTarget";
import { s } from "./styles";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  repoFullName?: string | null;
  headSha?: string | null;
  /** Deep link (?file=&line=): expand this file and scroll to it. */
  target?: DiffTarget | null;
}

/** Height of the sticky PR header, so group headers can stick right below it. */
function useStickyTop(): number {
  const [top, setTop] = React.useState(0);
  React.useEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-sticky-header]");
    if (!el) return;
    const measure = () => setTop(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return top;
}

export function DiffTab({ prId, filesCount, files, canComment, repoFullName, headSha, target }: DiffTabProps) {
  const t = useTranslations("prReview.smartDiff");
  const { data: comments } = usePrComments(prId);
  const { data: reviews } = usePrReviews(prId);
  const { data: smartDiff, isLoading: smartLoading } = useSmartDiff(prId);
  const create = useCreatePrComment(prId);
  const action = useFindingAction();
  const stickyTop = useStickyTop();
  const [order, setOrder] = React.useState<DiffOrder>("smart");
  // null = "no explicit choice": derive the default from whether findings exist.
  const [userShow, setUserShow] = React.useState<boolean | null>(null);

  const findings = React.useMemo(() => latestReviewFindings(reviews ?? []), [reviews]);
  // While reviews are still loading, do not claim "review not run yet".
  const agentByReview = React.useMemo(
    () => new Map((reviews ?? []).map((r) => [r.id, r.agent_id] as const)),
    [reviews],
  );
  const reviewed = reviews === undefined || hasReview(reviews);
  const groups = groupFiles(files, smartDiff);
  // Scroll only once the layout (grouped vs flat) has settled.
  useDiffTarget(target, !smartLoading);
  const commentCount = comments?.length ?? 0;
  const showComments = userShow ?? findings.length > 0;
  const total = commentCount + findings.length;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setUserShow(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : "Couldn't post the comment to GitHub.");
        throw err;
      }
    },
  };

  const findingApi: DiffFindingApi = {
    findings,
    showFindings: showComments,
    renderFinding: (f) => (
      <FindingCardEval
        key={f.id}
        agentId={agentByReview.get(f.review_id)}
        f={f}
        compact
        defaultExpanded
        pending={action.isPending && action.variables?.findingId === f.id}
        onAction={(a) => {
          const vars = { findingId: f.id, action: a, prId: prId ?? undefined };
          if (a === "learn") return action.mutateAsync(vars);
          action.mutate(vars);
        }}
        repoFullName={repoFullName}
        headSha={headSha}
      />
    ),
  };

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <div style={s.right}>
            {!reviewed && <span style={s.note}>{t("noReviewYet")}</span>}
            {total > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showComments ? "EyeOff" : "Eye"}
                onClick={() => setUserShow(!showComments)}
              >
                {t(showComments ? "hideComments" : "showComments", { count: total })}
              </Button>
            )}
            <OrderToggle order={order} onChange={setOrder} />
          </div>
        }
      >
        {t("filesChanged", { count: filesCount })}
      </SectionLabel>
      {order === "smart" && groups ? (
        <div style={s.groups}>
          {groups.map((g) => (
            <SmartDiffGroup
              key={g.role}
              group={g}
              reviewed={reviewed}
              stickyTop={stickyTop}
              commenting={commenting}
              findings={findingApi}
              target={target}
            />
          ))}
        </div>
      ) : (
        <DiffViewer
          files={files}
          commenting={commenting}
          findings={findingApi}
          target={target}
          scrollMarginTop={stickyTop}
        />
      )}
    </section>
  );
}
