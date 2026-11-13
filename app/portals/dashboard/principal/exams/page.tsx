'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Clock, Loader2, Circle, Pencil, CalendarClock, Activity,
  CheckCircle2, XCircle, AlertCircle, MonitorCheck,
} from 'lucide-react';

interface Exam {
  _id: string;
  title: string;
  subject: string;
  targetClass: string;
  section: string;
  objectiveCount: number;
  assessmentSlot?: string;
  durationMinutes: number;
  status: 'draft' | 'pending_review' | 'rejected' | 'live' | 'closed';
  questions: any[];
  createdBy?: { name: string; email: string };
  rejectionReason?: string;
  windowStart?: string;
  windowEnd?: string;
}

const STATUS_STYLE: Record<string, string> = {
  draft:          'bg-slate-500/15 text-slate-400 border-slate-500/25',
  pending_review: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
  rejected:       'bg-red-500/15 text-red-400 border-red-500/25',
  live:           'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  closed:         'bg-slate-600/15 text-slate-500 border-slate-600/25',
};

export default function PrincipalExamsPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const fetchExams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/principal/exams');
      const data = await res.json();
      setExams(data.exams ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchExams(); }, [fetchExams]);

  const approve = async (id: string) => {
    setBusy(id); setError('');
    try {
      const res = await fetch(`/api/principal/exams/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve: true }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? 'Failed to approve'); return; }
      fetchExams();
    } finally { setBusy(null); }
  };

  const reject = async () => {
    if (!rejectId) return;
    setBusy(rejectId); setError('');
    try {
      const res = await fetch(`/api/principal/exams/${rejectId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve: false, reason: rejectReason }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? 'Failed to reject'); return; }
      setRejectId(null); setRejectReason('');
      fetchExams();
    } finally { setBusy(null); }
  };

  const closeExam = async (id: string) => {
    setBusy(id);
    try {
      await fetch(`/api/principal/exams/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'closed' }),
      });
      fetchExams();
    } finally { setBusy(null); }
  };

  const pending = exams.filter((e) => e.status === 'pending_review');
  const live = exams.filter((e) => e.status === 'live');
  const others = exams.filter((e) => e.status !== 'pending_review' && e.status !== 'live');

  return (
    <div className="space-y-10 max-w-6xl pb-12">
      <div>
        <h1 className="text-2xl font-black text-white">CBT Exams</h1>
        <p className="text-slate-400 text-sm mt-1">Approve or reject teacher exams, monitor live sittings, and edit questions across both sections.</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl px-4 py-3 text-sm font-semibold">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-24 text-slate-500 gap-2"><Loader2 size={20} className="animate-spin" /> Loading…</div>
      ) : (
        <>
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Clock size={16} className="text-amber-400" />
              <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest">Pending Approval ({pending.length})</h2>
            </div>
            {pending.length === 0 ? (
              <Empty>Nothing waiting on review right now.</Empty>
            ) : (
              <ExamGrid exams={pending} busy={busy} onApprove={approve} onReject={setRejectId} onClose={closeExam} />
            )}
          </section>

          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Activity size={16} className="text-emerald-400" />
              <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest">Live Now ({live.length})</h2>
            </div>
            {live.length === 0 ? (
              <Empty>No exam is currently open to students.</Empty>
            ) : (
              <ExamGrid exams={live} busy={busy} onApprove={approve} onReject={setRejectId} onClose={closeExam} showMonitor />
            )}
          </section>

          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <MonitorCheck size={16} className="text-slate-500" />
              <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest">All Other Exams ({others.length})</h2>
            </div>
            {others.length === 0 ? (
              <Empty>No draft, closed, or rejected exams.</Empty>
            ) : (
              <ExamGrid exams={others} busy={busy} onApprove={approve} onReject={setRejectId} onClose={closeExam} />
            )}
          </section>
        </>
      )}

      {rejectId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0d0a24] border border-white/10 text-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h3 className="font-bold text-white mb-2">Reject this exam?</h3>
            <p className="text-slate-400 text-sm mb-4">Optionally tell the teacher what needs fixing.</p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              className="w-full text-sm text-white bg-white/5 border border-white/10 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-400/30 focus:border-red-400 placeholder:text-slate-600"
              placeholder="e.g. Question 12 has two correct-looking options"
            />
            <div className="flex gap-3 mt-4">
              <button onClick={reject} disabled={busy === rejectId} className="flex-1 flex items-center justify-center gap-2 bg-red-600 hover:bg-red-500 text-white py-2.5 rounded-xl text-sm font-bold disabled:opacity-40">
                {busy === rejectId ? <Loader2 size={15} className="animate-spin" /> : <XCircle size={15} />} Reject
              </button>
              <button onClick={() => { setRejectId(null); setRejectReason(''); }} className="px-5 py-2.5 rounded-xl text-sm font-bold text-slate-400 hover:bg-white/5">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white/[0.02] border border-dashed border-white/10 rounded-2xl p-6 text-center text-slate-500 text-sm">
      {children}
    </div>
  );
}

function ExamGrid({
  exams, busy, onApprove, onReject, onClose, showMonitor,
}: {
  exams: Exam[]; busy: string | null;
  onApprove: (id: string) => void; onReject: (id: string) => void;
  onClose: (id: string) => void; showMonitor?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {exams.map((exam) => (
        <div key={exam._id} className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-bold text-white truncate">{exam.title}</h3>
              <p className="text-slate-400 text-xs mt-0.5">{exam.subject} — {exam.targetClass} ({exam.section === 'science' ? 'Science' : 'College'})</p>
              {exam.createdBy && <p className="text-slate-500 text-[11px] mt-0.5">by {exam.createdBy.name}</p>}
            </div>
            <span className={`shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full border capitalize ${STATUS_STYLE[exam.status]}`}>
              {exam.status.replace('_', ' ')}
            </span>
          </div>

          {exam.status === 'rejected' && exam.rejectionReason && (
            <p className="mt-2 text-xs text-red-300 bg-red-500/10 border border-red-500/15 rounded-lg px-2.5 py-1.5">{exam.rejectionReason}</p>
          )}

          <div className="mt-3 flex items-center gap-4 text-xs text-slate-400 font-semibold">
            <span className="flex items-center gap-1.5"><Circle size={11} className={exam.questions.length === exam.objectiveCount ? 'text-emerald-400' : 'text-amber-400'} />{exam.questions.length}/{exam.objectiveCount} questions</span>
            <span className="flex items-center gap-1.5"><Clock size={11} />{exam.durationMinutes} min</span>
          </div>

          <div className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold">
            <CalendarClock size={11} className={exam.windowStart ? 'text-indigo-400' : 'text-red-400'} />
            {exam.windowStart ? (
              <span className="text-slate-400">
                Opens {new Date(exam.windowStart).toLocaleString()}{exam.windowEnd ? ` — locks ${new Date(exam.windowEnd).toLocaleString()}` : ''}
              </span>
            ) : (
              <span className="text-red-400">No start time set — cannot go live</span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/portals/dashboard/principal/exams/${exam._id}/build`} className="flex items-center gap-1.5 bg-white/5 hover:bg-white/10 text-slate-200 px-3 py-1.5 rounded-lg font-bold text-xs border border-white/10">
              <Pencil size={12} /> View / Edit
            </Link>

            {exam.status === 'pending_review' && (
              <>
                <button onClick={() => onApprove(exam._id)} disabled={busy === exam._id} className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg font-bold text-xs disabled:opacity-40">
                  {busy === exam._id ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />} Approve
                </button>
                <button onClick={() => onReject(exam._id)} className="flex items-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-300 px-3 py-1.5 rounded-lg font-bold text-xs border border-red-500/20">
                  <XCircle size={12} /> Reject
                </button>
              </>
            )}

            {exam.status === 'live' && (
              <>
                {showMonitor && (
                  <Link href={`/portals/dashboard/principal/exams/${exam._id}/monitor`} className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg font-bold text-xs">
                    <Activity size={12} /> Watch Live
                  </Link>
                )}
                <button onClick={() => onClose(exam._id)} disabled={busy === exam._id} className="flex items-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-300 px-3 py-1.5 rounded-lg font-bold text-xs border border-red-500/20 disabled:opacity-40">
                  Close Exam
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
