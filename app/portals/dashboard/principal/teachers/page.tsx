'use client';

import { useState, useEffect, useCallback } from 'react';
import { UserPlus, Loader2, CheckCircle, AlertCircle, GraduationCap, Mail, Users2 } from 'lucide-react';

interface Teacher {
  _id: string;
  section: string;
  assignedClass: string;
  subjects: string[];
  user?: { name: string; email: string };
}

export default function PrincipalTeachersPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [assignedClass, setAssignedClass] = useState('');
  const [section, setSection] = useState('college');
  const [subjects, setSubjects] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchTeachers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/principal/teachers');
      const data = await res.json();
      setTeachers(data.teachers ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTeachers(); }, [fetchTeachers]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(''); setSuccess('');
    try {
      const res = await fetch('/api/principal/teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, assignedClass, section, subjects }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? 'Failed to add teacher'); return; }
      setSuccess(
        data.defaultPassword
          ? `${name} added. Temporary password: ${data.defaultPassword} — share it with them to sign in.`
          : `${name} added successfully.`
      );
      setName(''); setEmail(''); setPassword(''); setAssignedClass(''); setSubjects(''); setSection('college');
      fetchTeachers();
    } catch {
      setError('Network error.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full text-sm text-white bg-white/5 placeholder-slate-600 border border-white/10 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-400/30 focus:border-indigo-400';

  return (
    <div className="max-w-5xl space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-black text-white">Teachers</h1>
        <p className="text-slate-400 text-sm mt-1">Add teaching staff and review every teacher on the roll. (Students are managed by the admin.)</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Add teacher form */}
        <form onSubmit={submit} className="lg:col-span-2 bg-white/[0.03] border border-white/[0.07] rounded-2xl p-6 space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <UserPlus size={18} className="text-indigo-400" />
            <h2 className="font-bold text-white">Add a Teacher</h2>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1.5">Full Name *</label>
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fatimah Bello" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1.5">Email *</label>
            <input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teacher@crescentacademy.edu.ng" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1.5">Password</label>
            <input className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank for default (Crescent123)" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1.5">Section *</label>
              <select className={inputCls} value={section} onChange={(e) => setSection(e.target.value)}>
                <option value="college">Crescent College</option>
                <option value="science">School of Science</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1.5">Assigned Class *</label>
              <input className={inputCls} value={assignedClass} onChange={(e) => setAssignedClass(e.target.value)} placeholder="e.g. JSS 1" required />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1.5">Subjects</label>
            <input className={inputCls} value={subjects} onChange={(e) => setSubjects(e.target.value)} placeholder="Comma-separated, e.g. Maths, English" />
          </div>

          {error && <p className="text-red-400 text-xs font-semibold flex items-center gap-1.5"><AlertCircle size={13} />{error}</p>}
          {success && <p className="text-emerald-400 text-xs font-semibold flex items-center gap-1.5"><CheckCircle size={13} />{success}</p>}

          <button type="submit" disabled={saving} className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 rounded-xl text-sm font-bold disabled:opacity-40 transition-all active:scale-95">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Add Teacher
          </button>
        </form>

        {/* Teacher list */}
        <div className="lg:col-span-3 space-y-3">
          <div className="flex items-center gap-2">
            <Users2 size={16} className="text-slate-500" />
            <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest">All Teachers ({teachers.length})</h2>
          </div>
          {loading ? (
            <div className="flex items-center justify-center py-20 text-slate-500 gap-2"><Loader2 size={18} className="animate-spin" /> Loading…</div>
          ) : teachers.length === 0 ? (
            <div className="bg-white/[0.02] border border-dashed border-white/10 rounded-2xl p-10 text-center text-slate-500 text-sm">
              No teachers yet. Add your first one on the left.
            </div>
          ) : (
            <div className="space-y-3">
              {teachers.map((t) => (
                <div key={t._id} className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-4 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/20 flex items-center justify-center shrink-0">
                    <GraduationCap size={18} className="text-indigo-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-white text-sm truncate">{t.user?.name ?? 'Unknown'}</p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 truncate"><Mail size={11} />{t.user?.email}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-slate-300">{t.assignedClass}</p>
                    <p className="text-[11px] text-slate-500">{t.section === 'science' ? 'Science' : 'College'}{t.subjects?.length ? ` · ${t.subjects.length} subject${t.subjects.length !== 1 ? 's' : ''}` : ''}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
