import { ConventionsView } from "./_components/ConventionsView";

/* Route: /repos/:repoId/conventions (Conventions Extractor). Thin route entry —
   the view and its sub-components are colocated under _components. */
export default function ConventionsPage() {
  return <ConventionsView />;
}
