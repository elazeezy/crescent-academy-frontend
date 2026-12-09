'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronLeft, Loader2, AlertCircle, Save, Table2, CheckCircle2, RotateCcw, Plus, X, PenLine,
} from 'lucide-react';
import { calculateGrade } from '@/lib/grading';
import { SECTIONS, getClassNamesForSection, type Section } from '@/lib/subjects';

const TERMS = ['1st Term', '2nd Term', '3rd Term'];
const SESSIONS = ['2024/2025', '2025/2026', '2026/2027'];
const FIELD_MAX = { test1: 10, test2: 10, test3: 10, examScore: 70 } as const;
type FieldKey = keyof typeof FIELD_MAX;
const FIELDS: { key: FieldKey; label: string; max: number }[] = [
  { key: 'test1', label: 'T1', max: 10 },
  { key: 'test2', label: 'T2', max: 10 },
  { key: 'test3', label: 'T3', max: 10 },
  { key: 'examScore', label: 'Exam', max: 70 },
];

interface Cell {
  test1: number; test2: number; test3: number; examScore: number;
  total: number; grade: string; isCbt: boolean;
}
interface StudentRow {
  id: string; name: string; studentId: string; initials: string;
  rows: Record<string, Cell>;
}
interface Cohort { term: string; session: string; count: number }
interface ClassSignatures {
  formMasterSignature: string; principalSignature: string; schoolStamp: string;
}
interface GridData {
  section: Section; class: string; term: string; session: string;
  subjects: string[]; customSubjects: string[]; students: StudentRow[];
  cohorts: Cohort[]; savedCount: number; signatures: ClassSignatures;
}
type SignatureType = keyof ClassSignatures;

const gradeColor = (g: string) => {
  if (g.startsWith('A')) return 'text-emerald-400';
  if (g.startsWith('B')) return 'text-sky-400';
  if (g.startsWith('C')) return 'text-amber-400';
  if (g.startsWith('D') || g.startsWith('E')) return 'text-orange-400';
  if (g.startsWith('F')) return 'text-red-400';
  return 'text-slate-500';
};

export default function ResultsGrid({
  apiBase,
  backHref,
  initialSection,
  initialClass,
}: {
  apiBase: string;
  backHref: string;
  initialSection?: Section;
  initialClass?: string;
}) {
  const sp = useSearchParams();
  const startSection: Section =
    (sp.get('section') as Section) === 'science' ? 'science'
      : (sp.get('section') as Section) === 'college' ? 'college'
        : (initialSection ?? 'college');
  const startClass = sp.get('class') ? decodeURIComponent(sp.get('class') as string) : (initialClass ?? '');

  const [section, setSection] = useState<Section>(startSection);
  const [targetClass, setTargetClass] = useState(startClass);
  const [academicSession, setAcademicSession] = useState(sp.get('session') || '2026/2027');
  const [term, setTerm] = useState(sp.get('term') || '1st Term');

  const [data, setData] = useState<GridData | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // studentId -> subject -> field -> value (only what the user actually changed)
  const [dirty, setDirty] = useState<Record<string, Record<string, Partial<Record<FieldKey, number>>>>>({});

  const classOptions = getClassNamesForSection(section);
  const subjectsApi = apiBase.replace(/\/grid$/, '/subjects');
  const signaturesApi = apiBase.replace(/\/grid$/, '/signatures');

  // ── Per-class signatures / stamp ──
  const [showSignatures, setShowSignatures] = useState(false);
  const [sigBusy, setSigBusy] = useState<SignatureType | null>(null);

  // ── Add / remove custom subject ──
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [addSection, setAddSection] = useState<Section>(startSection);
  const [addClass, setAddClass] = useState(startClass);
  const [subjectBusy, setSubjectBusy] = useState(false);
  const addClassOptions = getClassNamesForSection(addSection);

  const load = useCallback(async (over?: { term?: string; session?: string }) => {
    if (!targetClass) { setError('Pick a class to open its grid.'); return; }
    const t = over?.term ?? term;
    const s = over?.session ?? academicSession;
    setLoading(true); setError(''); setData(null); setDirty({}); setToast(null);
    try {
      const params = new URLSearchParams({ section, class: targetClass, term: t, session: s });
      const res = await fetch(`${apiBase}?${params}`);
      const json = await res.json();
      if (!res.ok) { setError(json.error ?? 'Failed to load grid'); return; }
      setData(json);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [apiBase, section, targetClass, term, academicSession]);

  const jumpTo = (c: Cohort) => {
    setTerm(c.term);
    setAcademicSession(c.session);
    load({ term: c.term, session: c.session });
  };

  const sameClass = (a: string, b: string) =>
    (a || '').replace(/[\s.]/g, '').toLowerCase() === (b || '').replace(/[\s.]/g, '').toLowerCase();

  const addSubject = async () => {
    const name = newSubject.trim();
    if (!name || !addClass) return;
    setSubjectBusy(true); setToast(null);
    try {
      const res = await fetch(subjectsApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: addSection, class: addClass, name }),
      });
      const json = await res.json();
      if (!res.ok) { setToast({ type: 'error', text: json.error ?? 'Could not add subject' }); return; }
      setNewSubject('');
      setShowAddSubject(false);
      setToast({ type: 'success', text: `"${name}" added to ${addClass}.` });
      // If the grid is currently showing that class, reload so the new column appears.
      if (data && addSection === section && sameClass(addClass, targetClass)) {
        load();
      }
    } catch {
      setToast({ type: 'error', text: 'Network error adding subject.' });
    } finally {
      setSubjectBusy(false);
    }
  };

  const uploadSignature = async (type: SignatureType, file: File) => {
    if (!data) return;
    setSigBusy(type); setToast(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('type', type);
      fd.append('section', data.section);
      fd.append('class', data.class);
      fd.append('term', data.term);
      fd.append('session', data.session);
      const res = await fetch(signaturesApi, { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) { setToast({ type: 'error', text: json.error ?? 'Upload failed' }); return; }
      setData((prev) => (prev ? { ...prev, signatures: { ...prev.signatures, [type]: json.url } } : prev));
      setToast({
        type: 'success',
        text: `Applied to ${json.updated} saved result${json.updated !== 1 ? 's' : ''} in ${data.class}.`,
      });
    } catch {
      setToast({ type: 'error', text: 'Network error uploading signature.' });
    } finally {
      setSigBusy(null);
    }
  };

  const removeSubject = async (name: string) => {
    if (!data) return;
    if (!confirm(`Remove the subject "${name}" from ${data.class}? It has nothing recorded in it, so it will be taken off this class's grid.`)) return;
    setSubjectBusy(true); setToast(null);
    try {
      const res = await fetch(subjectsApi, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: data.section, class: data.class, name }),
      });
      if (!res.ok) { const j = await res.json(); setToast({ type: 'error', text: j.error ?? 'Could not remove subject' }); return; }
      load();
    } catch {
      setToast({ type: 'error', text: 'Network error removing subject.' });
    } finally {
      setSubjectBusy(false);
    }
  };

  // Live value for a cell field = dirty override if present, else loaded value.
  const valueOf = (studentId: string, subject: string, field: FieldKey): number => {
    const d = dirty[studentId]?.[subject]?.[field];
    if (d !== undefined) return d;
    return data?.students.find((s) => s.id === studentId)?.rows[subject]?.[field] ?? 0;
  };

  // A subject can only be removed when nothing has been recorded in it — no student in
  // the loaded class has a saved total or a CBT score for it.
  const subjectHasScores = (subject: string) =>
    !!data?.students.some((s) => {
      const c = s.rows[subject];
      return !!c && (c.total > 0 || c.isCbt);
    });

  const liveTotalGrade = (studentId: string, subject: string) => {
    const t = valueOf(studentId, subject, 'test1')
      + valueOf(studentId, subject, 'test2')
      + valueOf(studentId, subject, 'test3')
      + valueOf(studentId, subject, 'examScore');
    const total = Math.min(t, 100);
    return { total, grade: total > 0 ? calculateGrade(total) : '-' };
  };

  const isCellDirty = (studentId: string, subject: string, field: FieldKey) =>
    dirty[studentId]?.[subject]?.[field] !== undefined;

  const setCell = (studentId: string, subject: string, field: FieldKey, raw: string) => {
    let v = parseFloat(raw);
    if (isNaN(v) || v < 0) v = 0;
    if (v > FIELD_MAX[field]) v = FIELD_MAX[field];
    setDirty((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        [subject]: { ...prev[studentId]?.[subject], [field]: v },
      },
    }));
  };

  const dirtyCount = useMemo(() => {
    let n = 0;
    for (const sub of Object.values(dirty)) for (const f of Object.values(sub)) n += Object.keys(f).length;
    return n;
  }, [dirty]);

  const dirtyStudents = useMemo(() => Object.keys(dirty).length, [dirty]);

  const save = async () => {
    if (!data || dirtyStudents === 0) return;
    setSaving(true); setToast(null);
    // Build one edit per touched student, sending the FULL current values of every
    // subject that student has any dirty field in (so partial edits still save a
    // complete, correct subject row).
    const edits = Object.entries(dirty).map(([studentId, subs]) => ({
      studentId,
      subjects: Object.keys(subs).map((subject) => ({
        subjectName: subject,
        test1: valueOf(studentId, subject, 'test1'),
        test2: valueOf(studentId, subject, 'test2'),
        test3: valueOf(studentId, subject, 'test3'),
        examScore: valueOf(studentId, subject, 'examScore'),
      })),
    }));
    try {
      const res = await fetch(apiBase, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term, session: academicSession, edits, section: data.section, class: data.class }),
      });
      const json = await res.json();
      if (!res.ok) { setToast({ type: 'error', text: json.error ?? 'Save failed' }); return; }
      const failed = (json.results ?? []).filter((r: any) => !r.saved);
      if (failed.length) {
        setToast({ type: 'error', text: `${failed.length} student(s) failed to save.` });
        return;
      }
      // Fold the saved values into the base data and clear dirty state.
      setData((prev) => {
        if (!prev) return prev;
        const students = prev.students.map((s) => {
          const subs = dirty[s.id];
          if (!subs) return s;
          const rows = { ...s.rows };
          for (const subject of Object.keys(subs)) {
            const total = Math.min(
              valueOf(s.id, subject, 'test1') + valueOf(s.id, subject, 'test2') +
              valueOf(s.id, subject, 'test3') + valueOf(s.id, subject, 'examScore'), 100,
            );
            rows[subject] = {
              ...rows[subject],
              test1: valueOf(s.id, subject, 'test1'),
              test2: valueOf(s.id, subject, 'test2'),
              test3: valueOf(s.id, subject, 'test3'),
              examScore: valueOf(s.id, subject, 'examScore'),
              total,
              grade: total > 0 ? calculateGrade(total) : '-',
            };
          }
          return { ...s, rows };
        });
        return { ...prev, students };
      });
      setDirty({});
      setToast({ type: 'success', text: `Saved ${edits.length} student${edits.length !== 1 ? 's' : ''}.` });
    } catch {
      setToast({ type: 'error', text: 'Network error while saving.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Keyboard navigation between input cells (spreadsheet feel) ──
  const gridRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const r = Number(el.dataset.r), c = Number(el.dataset.c);
    const move = (dr: number, dc: number) => {
      e.preventDefault();
      const next = gridRef.current?.querySelector<HTMLInputElement>(`input[data-r="${r + dr}"][data-c="${c + dc}"]`);
      if (next) { next.focus(); next.select(); }
    };
    if (e.key === 'ArrowDown' || e.key === 'Enter') move(1, 0);
    else if (e.key === 'ArrowUp') move(-1, 0);
    else if (e.key === 'ArrowRight' && (el.selectionStart ?? 0) >= el.value.length) move(0, 1);
    else if (e.key === 'ArrowLeft' && (el.selectionEnd ?? 0) <= 0) move(0, -1);
  };

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirtyCount > 0) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirtyCount]);

  return (
    <div className="space-y-6 pb-28">
      <div>
        <Link href={backHref} className="flex items-center gap-2 text-slate-500 hover:text-white text-sm font-medium mb-4 transition-colors w-fit">
          <ChevronLeft size={16} /> Back to Results
        </Link>
        <h1 className="text-2xl font-black text-white flex items-center gap-2">
          <Table2 size={20} className="text-emerald-400" /> Grid Entry
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          Edit every student&apos;s scores in one spreadsheet-style view — type across the row, Tab or arrow between cells.
        </p>
      </div>

      {/* Controls */}
      <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Section</label>
          <select
            value={section}
            onChange={(e) => {
              const next = e.target.value as Section;
              setSection(next);
              const opts = getClassNamesForSection(next);
              setTargetClass((c) => (opts.includes(c) ? c : (opts[0] ?? '')));
            }}
            className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30 focus:border-emerald-400"
          >
            {SECTIONS.map((s) => <option key={s.value} value={s.value} className="bg-slate-900">{s.label}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Class</label>
          <select
            value={targetClass}
            onChange={(e) => setTargetClass(e.target.value)}
            className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30 focus:border-emerald-400"
          >
            {!classOptions.includes(targetClass) && targetClass && <option value={targetClass} className="bg-slate-900">{targetClass}</option>}
            <option value="" className="bg-slate-900">Select class…</option>
            {classOptions.map((c) => <option key={c} value={c} className="bg-slate-900">{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Term</label>
          <select
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30 focus:border-emerald-400"
          >
            {TERMS.map((t) => <option key={t} value={t} className="bg-slate-900">{t}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Session</label>
          <select
            value={academicSession}
            onChange={(e) => setAcademicSession(e.target.value)}
            className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30 focus:border-emerald-400"
          >
            {SESSIONS.map((s) => <option key={s} value={s} className="bg-slate-900">{s}</option>)}
          </select>
        </div>
        <button
          onClick={() => load()}
          disabled={loading || !targetClass}
          className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-sm font-bold disabled:opacity-40 transition-all active:scale-95"
        >
          {loading ? <Loader2 size={15} className="animate-spin" /> : <Table2 size={15} />} Open Grid
        </button>
        <button
          onClick={() => {
            setShowAddSubject((v) => !v);
            setAddSection(section);
            setAddClass(targetClass || (classOptions[0] ?? ''));
          }}
          className="flex items-center gap-2 bg-white/8 hover:bg-white/14 text-white px-4 py-2.5 rounded-xl text-sm font-bold border border-white/10 transition-all active:scale-95"
        >
          <Plus size={15} /> Add Subject
        </button>
        <button
          onClick={() => setShowSignatures((v) => !v)}
          disabled={!data}
          title={data ? 'Upload the class teacher & principal signatures once for this whole class' : 'Open a class grid first'}
          className="flex items-center gap-2 bg-white/8 hover:bg-white/14 text-white px-4 py-2.5 rounded-xl text-sm font-bold border border-white/10 transition-all active:scale-95 disabled:opacity-40"
        >
          <PenLine size={15} /> Signatures
        </button>
      </div>

      {/* Add-subject inline form */}
      {showAddSubject && (
        <div className="bg-emerald-500/[0.06] border border-emerald-500/20 rounded-2xl p-5 flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[10px] font-bold text-emerald-300/80 uppercase tracking-wider mb-1.5">New subject name</label>
            <input
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addSubject(); }}
              placeholder="e.g. Further Mathematics"
              autoFocus
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Section</label>
            <select
              value={addSection}
              onChange={(e) => {
                const next = e.target.value as Section;
                setAddSection(next);
                const opts = getClassNamesForSection(next);
                setAddClass((c) => (opts.includes(c) ? c : (opts[0] ?? '')));
              }}
              className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
            >
              {SECTIONS.map((s) => <option key={s.value} value={s.value} className="bg-slate-900">{s.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Class</label>
            <select
              value={addClass}
              onChange={(e) => setAddClass(e.target.value)}
              className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
            >
              {addClassOptions.map((c) => <option key={c} value={c} className="bg-slate-900">{c}</option>)}
            </select>
          </div>
          <button
            onClick={addSubject}
            disabled={subjectBusy || !newSubject.trim() || !addClass}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-sm font-bold disabled:opacity-40 transition-all active:scale-95"
          >
            {subjectBusy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Add to class
          </button>
          <p className="w-full text-[11px] text-slate-400">
            The subject becomes a column for every student in that class, and is saved so it stays.
          </p>
        </div>
      )}

      {/* Per-class signatures / stamp */}
      {data && showSignatures && (
        <div className="bg-sky-500/[0.05] border border-sky-500/20 rounded-2xl p-5">
          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <PenLine size={15} className="text-sky-300" /> Signatures for {data.class}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Upload each one <span className="text-sky-300 font-semibold">once</span> for {data.term}, {data.session} — it is stamped onto every student&apos;s report card in this class.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SignatureBox
              label="Class Teacher / Form Master"
              shape="rect"
              url={data.signatures.formMasterSignature}
              busy={sigBusy === 'formMasterSignature'}
              onPick={(f) => uploadSignature('formMasterSignature', f)}
            />
            <SignatureBox
              label="Principal's Signature"
              shape="rect"
              url={data.signatures.principalSignature}
              busy={sigBusy === 'principalSignature'}
              onPick={(f) => uploadSignature('principalSignature', f)}
            />
            <SignatureBox
              label="Official School Stamp"
              shape="circle"
              url={data.signatures.schoolStamp}
              busy={sigBusy === 'schoolStamp'}
              onPick={(f) => uploadSignature('schoolStamp', f)}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl px-4 py-3 text-sm font-semibold">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* Quick-jump to terms/sessions that already hold saved scores */}
      {data && data.cohorts.length > 0 && (
        <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2.5">
            Saved scores exist for these terms — tap to load them
          </p>
          <div className="flex flex-wrap gap-2">
            {data.cohorts.map((c) => {
              const active = c.term === data.term && c.session === data.session;
              return (
                <button
                  key={`${c.term}|${c.session}`}
                  onClick={() => jumpTo(c)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                    active
                      ? 'bg-emerald-500 text-white border-emerald-400'
                      : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10 hover:border-emerald-400/40'
                  }`}
                >
                  {c.term} · {c.session}
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${active ? 'bg-white/20' : 'bg-emerald-500/20 text-emerald-300'}`}>
                    {c.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {data && (data.students.length === 0 ? (
        <div className="py-20 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02]">
          <p className="text-slate-400 font-semibold">No students in {data.class}.</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 flex-wrap text-sm">
            <p className="text-slate-300">
              <span className="font-bold text-white">{data.students.length}</span> students ·{' '}
              <span className="font-bold text-white">{data.subjects.length}</span> subjects ·{' '}
              <span className="text-emerald-300 font-semibold">{data.term}</span>, {data.session} ·{' '}
              <span className={`font-semibold ${data.savedCount > 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                {data.savedCount} already have scores
              </span>
            </p>
            {dirtyCount > 0 && (
              <span className="text-amber-300 font-semibold">
                {dirtyCount} unsaved cell{dirtyCount !== 1 ? 's' : ''} across {dirtyStudents} student{dirtyStudents !== 1 ? 's' : ''}
              </span>
            )}
          </div>

          {/* The grid */}
          <div ref={gridRef} className="overflow-auto rounded-2xl border border-white/12 bg-slate-900 max-h-[72vh] shadow-xl shadow-black/30">
            <table className="border-separate border-spacing-0 text-sm">
              <thead>
                {/* Subject group header */}
                <tr>
                  <th className="sticky left-0 top-0 z-30 bg-slate-800 border-b border-r border-white/15 px-4 py-2.5 text-left align-bottom min-w-[230px]">
                    <span className="text-[11px] font-bold text-slate-200 uppercase tracking-widest">Student</span>
                  </th>
                  {data.subjects.map((subject, i) => (
                    <th
                      key={subject}
                      colSpan={5}
                      className={`sticky top-0 z-20 border-b border-r border-white/15 px-3 py-2.5 text-center ${i % 2 === 0 ? 'bg-slate-800' : 'bg-slate-800/80'}`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-[13px] font-bold text-white whitespace-nowrap">{subject}</span>
                        {!subjectHasScores(subject) && (
                          <button
                            onClick={() => removeSubject(subject)}
                            title={`Remove "${subject}" from this class (nothing recorded in it)`}
                            className="text-slate-400 hover:text-red-400 transition-colors"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </span>
                    </th>
                  ))}
                </tr>
                {/* Field sub-header */}
                <tr>
                  <th className="sticky left-0 top-[43px] z-30 bg-slate-800 border-b border-r border-white/15 px-4 py-1.5 text-left">
                    <span className="text-[10px] font-semibold text-slate-400">Name · ID</span>
                  </th>
                  {data.subjects.map((subject) => (
                    [...FIELDS.map((f) => (
                      <th key={subject + f.key} className="sticky top-[43px] z-20 bg-slate-800 border-b border-white/12 px-1.5 py-1.5 text-center min-w-[48px]">
                        <span className="text-[10px] font-bold text-slate-300">{f.label}</span>
                      </th>
                    )),
                    <th key={subject + '-tot'} className="sticky top-[43px] z-20 bg-slate-800 border-b border-r border-white/15 px-1.5 py-1.5 text-center min-w-[58px]">
                      <span className="text-[10px] font-bold text-emerald-300">Tot</span>
                    </th>]
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.students.map((student, rIdx) => (
                  <tr key={student.id} className="group">
                    <th className={`sticky left-0 z-10 border-b border-r border-white/10 px-4 py-2 text-left min-w-[230px] transition-colors group-hover:bg-slate-700 ${rIdx % 2 === 0 ? 'bg-slate-900' : 'bg-slate-800'}`}>
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 shrink-0 rounded-lg bg-emerald-500/25 border border-emerald-400/30 flex items-center justify-center text-[11px] font-black text-white">
                          {student.initials}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-white text-[14px] leading-tight truncate">{student.name}</p>
                          <p className="text-[10px] text-emerald-300/80 font-mono truncate">{student.studentId}</p>
                        </div>
                      </div>
                    </th>
                    {data.subjects.map((subject, sIdx) => {
                      const { total, grade } = liveTotalGrade(student.id, subject);
                      return (
                        [...FIELDS.map((f, fIdx) => {
                          const colIndex = sIdx * 4 + fIdx;
                          const edited = isCellDirty(student.id, subject, f.key);
                          const hasSaved = !edited && (valueOf(student.id, subject, f.key) || 0) > 0;
                          return (
                            <td key={subject + f.key} className={`border-b border-white/8 p-0 text-center ${rIdx % 2 === 0 ? 'bg-slate-900' : 'bg-slate-800/60'}`}>
                              <input
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={f.max}
                                data-r={rIdx}
                                data-c={colIndex}
                                value={valueOf(student.id, subject, f.key) || ''}
                                placeholder="0"
                                onFocus={(e) => e.currentTarget.select()}
                                onKeyDown={onKeyDown}
                                onChange={(e) => setCell(student.id, subject, f.key, e.target.value)}
                                className={`w-full h-9 text-center text-[13px] font-semibold outline-none placeholder:text-slate-600 focus:bg-emerald-500/20 focus:ring-2 focus:ring-inset focus:ring-emerald-400 transition-colors ${
                                  edited
                                    ? 'text-amber-200 bg-amber-500/20'
                                    : hasSaved
                                      ? 'text-white bg-emerald-500/5'
                                      : 'text-slate-200 bg-transparent'
                                }`}
                              />
                            </td>
                          );
                        }),
                        <td key={subject + '-tot'} className={`border-b border-r border-white/12 px-1.5 py-1 text-center ${rIdx % 2 === 0 ? 'bg-slate-800/70' : 'bg-slate-700/40'}`}>
                          <div className="leading-tight">
                            <span className="text-[13px] font-black text-white">{total || '–'}</span>
                            <span className={`block text-[10px] font-bold ${gradeColor(grade)}`}>{grade}</span>
                          </div>
                        </td>]
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-slate-500">
            Every score is editable. Cells with a saved score are tinted green; edits you haven&apos;t saved are amber.
          </p>
        </>
      ))}

      {/* Sticky save bar */}
      {data && data.students.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-[#0b1220]/95 backdrop-blur border-t border-white/10 px-4 py-3">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm min-w-0">
              {toast ? (
                <span className={`flex items-center gap-1.5 font-semibold ${toast.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                  {toast.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />} {toast.text}
                </span>
              ) : dirtyCount > 0 ? (
                <span className="text-amber-400 font-semibold truncate">{dirtyCount} unsaved change{dirtyCount !== 1 ? 's' : ''}</span>
              ) : (
                <span className="text-slate-500">All changes saved.</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {dirtyCount > 0 && (
                <button
                  onClick={() => { setDirty({}); setToast(null); }}
                  className="flex items-center gap-1.5 bg-white/8 hover:bg-white/14 text-slate-300 px-4 py-2.5 rounded-xl text-sm font-bold border border-white/10 transition-all active:scale-95"
                >
                  <RotateCcw size={14} /> Discard
                </button>
              )}
              <button
                onClick={save}
                disabled={saving || dirtyCount === 0}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-2.5 rounded-xl text-sm font-bold disabled:opacity-40 transition-all active:scale-95"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Save all{dirtyStudents > 0 ? ` (${dirtyStudents})` : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SignatureBox({ label, url, shape, busy, onPick }: {
  label: string;
  url: string;
  shape: 'rect' | 'circle';
  busy: boolean;
  onPick: (file: File) => void;
}) {
  const preview = shape === 'circle' ? 'w-24 h-24 rounded-full mx-auto' : 'w-full h-20 rounded-xl';
  return (
    <div className="flex flex-col items-center gap-3 bg-white/[0.02] border border-white/8 rounded-2xl p-4 text-center">
      <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wider leading-snug">{label}</p>
      <div className={`${preview} border-2 border-dashed border-white/15 bg-slate-800/60 overflow-hidden flex items-center justify-center`}>
        {url
          ? <img src={url} alt={label} className="w-full h-full object-contain" />
          : <span className="text-[10px] text-slate-600 font-medium">No image</span>}
      </div>
      <label className={`inline-flex items-center gap-2 cursor-pointer text-xs font-bold px-4 py-2 rounded-xl transition-all active:scale-95 ${
        url ? 'bg-white/8 hover:bg-white/14 text-slate-300 border border-white/10' : 'bg-sky-600 hover:bg-sky-500 text-white'
      }`}>
        {busy
          ? <><Loader2 size={13} className="animate-spin" /> Uploading…</>
          : url ? '↑ Replace' : '↑ Upload'}
        <input
          type="file"
          accept="image/*"
          className="hidden"
          disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }}
        />
      </label>
      {url && <p className="text-[10px] text-emerald-400 font-semibold">✓ Uploaded</p>}
    </div>
  );
}
