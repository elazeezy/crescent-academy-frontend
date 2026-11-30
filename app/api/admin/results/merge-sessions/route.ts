import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import Result from '@/models/Result';

export const dynamic = 'force-dynamic';

// One-time maintenance: consolidate every result saved under `from` into `to`.
// Rule (chosen by the school): when the SAME student + term already exists under
// `to`, the `to` record wins and the `from` record is discarded; otherwise the
// `from` record is simply relabelled to `to`. Admin-only and destructive, so it
// supports a non-writing "preview" before "apply".
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== 'admin') {
    return NextResponse.json({ error: 'Unauthorized — admin only' }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const mode = body.mode === 'apply' ? 'apply' : 'preview';

  // ── Delete an entire session's results ──
  if (body.op === 'delete') {
    const target = typeof body.session === 'string' ? body.session.trim() : '';
    if (!target) {
      return NextResponse.json({ error: 'A session to delete is required' }, { status: 400 });
    }
    try {
      await dbConnect();
      const count = await Result.countDocuments({ session: target });
      if (mode === 'preview') {
        return NextResponse.json({ op: 'delete', mode: 'preview', session: target, count });
      }
      const res = await Result.deleteMany({ session: target });
      return NextResponse.json({ op: 'delete', mode: 'apply', session: target, deleted: res.deletedCount ?? 0 });
    } catch (err: any) {
      console.error('delete-session error:', err);
      return NextResponse.json({ error: err?.message ?? 'Failed to delete session' }, { status: 500 });
    }
  }

  const from = typeof body.from === 'string' ? body.from.trim() : '';
  const to = typeof body.to === 'string' ? body.to.trim() : '';

  if (!from || !to) {
    return NextResponse.json({ error: 'Both "from" and "to" sessions are required' }, { status: 400 });
  }
  if (from === to) {
    return NextResponse.json({ error: 'The two sessions must be different' }, { status: 400 });
  }

  try {
    await dbConnect();

    const fromResults = (await Result.find({ session: from }, '_id student term').lean()) as any[];
    const toResults = (await Result.find({ session: to }, '_id student term').lean()) as any[];

    // (student, term) pairs that already exist under the target session.
    const toKeys = new Set(toResults.map((r) => `${r.student}|${r.term}`));

    const collisions = fromResults.filter((r) => toKeys.has(`${r.student}|${r.term}`));
    const relabels = fromResults.filter((r) => !toKeys.has(`${r.student}|${r.term}`));

    const summary = {
      from,
      to,
      fromCount: fromResults.length,     // total records currently under `from`
      toCountBefore: toResults.length,   // total records already under `to`
      relabelCount: relabels.length,     // will be moved (no clash)
      discardCount: collisions.length,   // will be deleted (clash, `to` wins)
      toCountAfter: toResults.length + relabels.length,
    };

    if (mode === 'preview') {
      return NextResponse.json({ mode: 'preview', ...summary });
    }

    // ── APPLY ──
    // 1) Delete the clashing `from` records first so the relabel can't hit the
    //    unique (student, term, session) index.
    let deleted = 0;
    if (collisions.length > 0) {
      const res = await Result.deleteMany({ _id: { $in: collisions.map((r) => r._id) } });
      deleted = res.deletedCount ?? 0;
    }
    // 2) Relabel the remaining `from` records to `to`.
    let moved = 0;
    if (relabels.length > 0) {
      const res = await Result.updateMany(
        { _id: { $in: relabels.map((r) => r._id) } },
        { $set: { session: to } },
      );
      moved = res.modifiedCount ?? 0;
    }

    return NextResponse.json({ mode: 'apply', ...summary, deleted, moved });
  } catch (err: any) {
    console.error('merge-sessions error:', err);
    return NextResponse.json({ error: err?.message ?? 'Failed to merge sessions' }, { status: 500 });
  }
}
