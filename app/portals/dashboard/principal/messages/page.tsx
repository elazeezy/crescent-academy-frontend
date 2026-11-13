'use client';

import { useState, useEffect, useCallback } from 'react';
import { Send, Loader2, CheckCircle, AlertCircle, Megaphone, MessageSquare } from 'lucide-react';

interface Message {
  _id: string;
  title: string;
  message: string;
  createdAt: string;
}

export default function PrincipalMessagesPage() {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [history, setHistory] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/principal/notifications');
      const data = await res.json();
      setHistory(data.notifications ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true); setError(''); setSuccess('');
    try {
      const res = await fetch('/api/principal/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, message }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? 'Failed to send'); return; }
      setSuccess('Message sent to every student.');
      setTitle(''); setMessage('');
      setTimeout(() => setSuccess(''), 4000);
      fetchHistory();
    } catch {
      setError('Network error.');
    } finally {
      setSending(false);
    }
  };

  const inputCls = 'w-full text-sm text-white bg-white/5 placeholder-slate-600 border border-white/10 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-400/30 focus:border-indigo-400';

  return (
    <div className="max-w-5xl space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-black text-white">Message Students</h1>
        <p className="text-slate-400 text-sm mt-1">Send an announcement that appears in every student&apos;s portal across both sections.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Composer */}
        <form onSubmit={send} className="lg:col-span-2 bg-white/[0.03] border border-white/[0.07] rounded-2xl p-6 space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <Megaphone size={18} className="text-indigo-400" />
            <h2 className="font-bold text-white">New Announcement</h2>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1.5">Title *</label>
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Mid-term break" maxLength={120} required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1.5">Message *</label>
            <textarea className={inputCls} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Type your message to all students…" required />
          </div>

          {error && <p className="text-red-400 text-xs font-semibold flex items-center gap-1.5"><AlertCircle size={13} />{error}</p>}
          {success && <p className="text-emerald-400 text-xs font-semibold flex items-center gap-1.5"><CheckCircle size={13} />{success}</p>}

          <button type="submit" disabled={sending} className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 rounded-xl text-sm font-bold disabled:opacity-40 transition-all active:scale-95">
            {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send to All Students
          </button>
        </form>

        {/* History */}
        <div className="lg:col-span-3 space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquare size={16} className="text-slate-500" />
            <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest">Sent ({history.length})</h2>
          </div>
          {loading ? (
            <div className="flex items-center justify-center py-20 text-slate-500 gap-2"><Loader2 size={18} className="animate-spin" /> Loading…</div>
          ) : history.length === 0 ? (
            <div className="bg-white/[0.02] border border-dashed border-white/10 rounded-2xl p-10 text-center text-slate-500 text-sm">
              Nothing sent yet. Your announcements will appear here.
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((m) => (
                <div key={m._id} className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-bold text-white text-sm">{m.title}</p>
                    <span className="text-[11px] text-slate-500 shrink-0">{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-sm text-slate-400 mt-1 whitespace-pre-wrap">{m.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
