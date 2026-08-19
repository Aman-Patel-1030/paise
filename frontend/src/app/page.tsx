import { Suspense } from "react";

import { Dashboard } from "@/components/dashboard/Dashboard";
import { Skeleton } from "@/components/ui/States";

/**
 * `useSearchParams` requires a Suspense boundary in the App Router, and the
 * whole dashboard reads its state from the URL -- so the boundary lives here,
 * at the page level, rather than being scattered through the tree.
 */
export default function DashboardPage() {
  return (
    <Suspense fallback={<Skeleton height={420} radius="var(--radius-lg)" />}>
      <Dashboard />
    </Suspense>
  );
}
