'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft, Loader2, AlertTriangle, CheckCircle2, ArrowRight, Eye, ShieldAlert, Trash2,
} from 'lucide-react';

const SESSIONS = ['2024/2025', '2025/2026', '2026/2027'];

interface Summary {
  from: string; to: string;
  fromCount: number; toCountBefore: number;
  relabelCount: number; discardCount: number; toCountAfter: number;
  deleted?: number; moved?: number;
}

export default function MergeSessionsPage() {
  const [from, setFrom] = useState('2025/2026');
  const [to, setTo] = useState('2026/2027');
  const [preview, setPreview] = useState<Summary | null>(null);
  const [applied, setApplied] = useState<Summary | null>(null);
  const [loading, setLoading] = useState<'preview' | 'apply' | null>(null);
  const [error, setError] = useState('');
  const [confirmText, setConfirmText] = useState('');

  const run = async (mode: 'preview' | 'apply') => {
    setLoading(mode); setError('');
    if (mode === 'preview') { setPreview(null); setApplied(null); setConfirmText(''); }
    try {
      const res = await fetch('/api/admin/results/merge-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, mode }),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error ?? 'Request failed'); return; }
      if (mode === 'preview') setPreview(json);
      else { setApplied(json); setPreview(null); }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(null);
    }
  };

  const canApply = preview && confirmText.trim().toUpperCase() === 'MERGE';

  // ── Delete an entire session ──
  const [delSession, setDelSession] = useState('2025/2026');
  const [delCount, setDelCount] = useState<number | null>(null);
  const [delDone, setDelDone] = useState<number | null>(null);
  const [delLoading, setDelLoading] = useState<'preview' | 'apply' | null>(null);
  const [delConfirm, setDelConfirm] = useState('');
  const [delError, setDelError] = useState('');

  const runDelete = async (mode: 'preview' | 'apply') => {
    setDelLoading(mode); setDelError('');
    if (mode === 'preview') { setDelCount(null); setDelDone(null); setDelConfirm(''); }
    try {
      const res = await fetch('/api/admin/results/merge-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'delete', session: delSession, mode }),
      });
      const json = await res.json();
      if (!res.ok) { setDelError(json.error ?? 'Request failed'); return; }
      if (mode === 'preview') setDelCount(json.count);
      else { setDelDone(json.deleted); setDelCount(null); }
    } catch {
      setDelError('Network error. Please try again.');
    } finally {
      setDelLoading(null);
    }
  };
  const canDelete = delCount !== null && delCount > 0 && delConfirm.trim().toUpperCase() === 'DELETE';

  return (
    <div className="max-w-2xl space-y-6 pb-16">
      <div>
        <Link href="/portals/dashboard/admin/results" className="flex items-center gap-2 text-slate-400 hover:text-white text-sm font-medium mb-4 transition-colors w-fit">
          <ArrowLeft size={16} /> Back to Results
        </Link>
        <h1 className="text-2xl font-black text-white flex items-center gap-2">
          <ShieldAlert size={20} className="text-amber-400" /> Consolidate Sessions
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          Move every saved result from one session into another. Where a student already has
          the same term in the target session, the <span className="font-semibold text-white">target</span> record
          is kept and the source one is discarded.
        </p>
      </div>

      {/* Danger note */}
      <div className="flex items-start gap-3 bg-amber-500/10 border border-amber-500/25 rounded-2xl px-4 py-3">
        <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
        <p className="text-amber-200/90 text-sm">
          This permanently changes saved report-card data and <span className="font-bold">cannot be undone</span>.
          Always run <span className="font-bold">Preview</span> first and consider backing up your database before applying.
        </p>
      </div>

      {/* Session pickers */}
      <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5">
        <div className="flex items-end gap-3 flex-wrap">
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Move FROM</label>
            <select value={from} onChange={(e) => { setFrom(e.target.value); setPreview(null); setApplied(null); }}
              className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30">
              {SESSIONS.map((s) => <option key={s} value={s} className="bg-slate-900">{s}</option>)}
            </select>
          </div>
          <ArrowRight size={18} className="text-slate-500 mb-2.5" />
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Into (keeps on clash)</label>
            <select value={to} onChange={(e) => { setTo(e.target.value); setPreview(null); setApplied(null); }}
              className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30">
              {SESSIONS.map((s) => <option key={s} value={s} className="bg-slate-900">{s}</option>)}
            </select>
          </div>
          <button
            onClick={() => run('preview')}
            disabled={loading !== null || from === to}
            className="flex items-center gap-2 bg-white/8 hover:bg-white/14 text-white px-5 py-2.5 rounded-xl text-sm font-bold border border-white/10 disabled:opacity-40 transition-all active:scale-95"
          >
            {loading === 'preview' ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />} Preview
          </button>
        </div>
        {from === to && <p className="text-amber-300 text-xs mt-2">Pick two different sessions.</p>}
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl px-4 py-3 text-sm font-semibold">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {/* Preview result */}
      {preview && (
        <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 space-y-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Dry run — nothing changed yet</p>
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: `Records in ${preview.from}`, value: preview.fromCount, color: 'text-white' },
              { label: `Already in ${preview.to}`, value: preview.toCountBefore, color: 'text-white' },
              { label: 'Will be MOVED', value: preview.relabelCount, color: 'text-emerald-400' },
              { label: 'Will be DISCARDED (clash)', value: preview.discardCount, color: 'text-amber-400' },
            ].map((s) => (
              <div key={s.label} className="bg-white/[0.02] border border-white/8 rounded-xl p-3">
                <p className="text-[11px] text-slate-400 font-semibold">{s.label}</p>
                <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
              </div>
            ))}
          </div>
          <p className="text-sm text-slate-300">
            After applying, <span className="font-bold text-white">{preview.to}</span> will hold{' '}
            <span className="font-bold text-emerald-300">{preview.toCountAfter}</span> results in total.
          </p>

          {preview.fromCount === 0 ? (
            <p className="text-slate-400 text-sm">Nothing to move — there are no results under {preview.from}.</p>
          ) : (
            <div className="border-t border-white/8 pt-4 space-y-3">
              <label className="block text-sm text-slate-300">
                Type <span className="font-mono font-bold text-white">MERGE</span> to confirm, then apply:
              </label>
              <div className="flex items-center gap-3 flex-wrap">
                <input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="MERGE"
                  className="w-40 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                />
                <button
                  onClick={() => run('apply')}
                  disabled={!canApply || loading !== null}
                  className="flex items-center gap-2 bg-amber-600 hover:bg-amber-500 text-white px-5 py-2.5 rounded-xl text-sm font-bold disabled:opacity-40 transition-all active:scale-95"
                >
                  {loading === 'apply' ? <Loader2 size={15} className="animate-spin" /> : <ShieldAlert size={15} />} Apply — move {preview.from} → {preview.to}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ───────── Delete a whole session ───────── */}
      <div className="border-t border-white/10 pt-6 mt-2">
        <h2 className="text-lg font-black text-white flex items-center gap-2">
          <Trash2 size={18} className="text-red-400" /> Delete a whole session
        </h2>
        <p className="text-slate-400 text-sm mt-1 mb-4">
          Permanently delete <span className="font-semibold text-white">every</span> result saved under one session.
          Use this only to clear a session entered by mistake. This does not move anything — it erases it.
        </p>

        <div className="bg-red-500/[0.06] border border-red-500/20 rounded-2xl p-5 space-y-4">
          <div className="flex items-end gap-3 flex-wrap">
            <div>
              <label className="block text-[10px] font-bold text-red-300/80 uppercase tracking-wider mb-1.5">Session to delete</label>
              <select
                value={delSession}
                onChange={(e) => { setDelSession(e.target.value); setDelCount(null); setDelDone(null); }}
                className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-400/30"
              >
                {SESSIONS.map((s) => <option key={s} value={s} className="bg-slate-900">{s}</option>)}
              </select>
            </div>
            <button
              onClick={() => runDelete('preview')}
              disabled={delLoading !== null}
              className="flex items-center gap-2 bg-white/8 hover:bg-white/14 text-white px-5 py-2.5 rounded-xl text-sm font-bold border border-white/10 disabled:opacity-40 transition-all active:scale-95"
            >
              {delLoading === 'preview' ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />} Preview
            </button>
          </div>

          {delError && <p className="text-red-400 text-sm font-semibold flex items-center gap-2"><AlertTriangle size={15} /> {delError}</p>}

          {delCount !== null && (
            delCount === 0 ? (
              <p className="text-slate-300 text-sm">There are no results under {delSession} — nothing to delete.</p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-200">
                  This will permanently delete <span className="font-black text-red-300">{delCount}</span> result record(s) under{' '}
                  <span className="font-bold text-white">{delSession}</span>. This cannot be undone.
                </p>
                <div className="flex items-center gap-3 flex-wrap">
                  <input
                    value={delConfirm}
                    onChange={(e) => setDelConfirm(e.target.value)}
                    placeholder="DELETE"
                    className="w-40 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-red-400/40"
                  />
                  <button
                    onClick={() => runDelete('apply')}
                    disabled={!canDelete || delLoading !== null}
                    className="flex items-center gap-2 bg-red-600 hover:bg-red-500 text-white px-5 py-2.5 rounded-xl text-sm font-bold disabled:opacity-40 transition-all active:scale-95"
                  >
                    {delLoading === 'apply' ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Delete {delSession} permanently
                  </button>
                </div>
              </div>
            )
          )}

          {delDone !== null && (
            <p className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
              <CheckCircle2 size={16} /> Deleted {delDone} result(s) from {delSession}.
            </p>
          )}
        </div>
      </div>

      {/* Applied result */}
      {applied && (
        <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-2xl p-5 space-y-2">
          <p className="flex items-center gap-2 text-emerald-300 font-bold">
            <CheckCircle2 size={18} /> Done — sessions consolidated
          </p>
          <p className="text-sm text-slate-200">
            Moved <span className="font-bold text-emerald-300">{applied.moved ?? 0}</span> record(s) from{' '}
            {applied.from} to {applied.to}, and discarded{' '}
            <span className="font-bold text-amber-300">{applied.deleted ?? 0}</span> clashing record(s).
          </p>
          <p className="text-xs text-slate-400">
            {applied.to} now holds about {applied.toCountAfter} results. Open Grid Entry on {applied.to} to verify.
          </p>
        </div>
      )}
    </div>
  );
}
