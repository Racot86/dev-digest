import { MultiAgentView } from "./_components/MultiAgentView";

/* Route: /repos/:repoId/multi-agent (Multi-Agent Review). Thin route entry —
   the view and its sub-components are colocated under _components. */
export default function MultiAgentPage() {
  return <MultiAgentView />;
}
