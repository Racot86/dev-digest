/* Route: /agent-performance — thin shell; the view lives in _components. */
import { Suspense } from "react";
import { AgentPerformanceView } from "./_components/AgentPerformanceView";

export default function AgentPerformancePage() {
  // useSearchParams (the period lives in the URL) needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <AgentPerformanceView />
    </Suspense>
  );
}
