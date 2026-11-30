import { Suspense } from 'react';
import ResultsGrid from '@/components/results/ResultsGrid';

export const dynamic = 'force-dynamic';

export default function TeacherResultsGridPage() {
  return (
    <Suspense fallback={<div className="p-10 text-slate-500 text-sm">Loading grid…</div>}>
      <ResultsGrid
        apiBase="/api/teacher/results/grid"
        backHref="/portals/dashboard/teacher/results"
      />
    </Suspense>
  );
}
