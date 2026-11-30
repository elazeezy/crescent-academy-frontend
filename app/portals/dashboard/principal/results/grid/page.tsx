import { Suspense } from 'react';
import ResultsGrid from '@/components/results/ResultsGrid';

export const dynamic = 'force-dynamic';

export default function PrincipalResultsGridPage() {
  return (
    <Suspense fallback={<div className="p-10 text-slate-500 text-sm">Loading grid…</div>}>
      <ResultsGrid
        apiBase="/api/principal/results/grid"
        backHref="/portals/dashboard/principal/results"
      />
    </Suspense>
  );
}
