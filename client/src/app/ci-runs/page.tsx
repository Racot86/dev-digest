/* Route: /ci-runs — thin shell; the view (client) lives in _components/CiRunsView. */
import { Suspense } from "react";
import { CiRunsView } from "./_components/CiRunsView";

export default function CiRunsPage() {
  // useSearchParams (filters live in the URL) needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <CiRunsView />
    </Suspense>
  );
}
