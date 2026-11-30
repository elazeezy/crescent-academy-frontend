import { Suspense } from 'react';
import ResultsGrid from '@/components/results/ResultsGrid';

export const dynamic = 'force-dynamic';

export default function AdminResultsGridPage() {
  return (
    <Suspense fallback={<div className="p-10 text-slate-500 text-sm">Loading grid…</div>}>
      <ResultsGrid
        apiBase="/api/admin/results/grid"
        backHref="/portals/dashboard/admin/results"
      />
    </Suspense>
  );
}
