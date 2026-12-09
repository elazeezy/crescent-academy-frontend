import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { addCustomSubject, removeCustomSubject } from '@/lib/resultsGrid';
import type { Section } from '@/lib/subjects';

export const dynamic = 'force-dynamic';

const ROLE = 'principal';

function asSection(v: any): Section {
  return v === 'science' ? 'science' : 'college';
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== ROLE) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid body' }, { status: 400 }); }

  const result = await addCustomSubject({
    section: asSection(body.section),
    className: body.class ?? body.className,
    name: body.name,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ message: 'Subject added' });
}

export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== ROLE) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid body' }, { status: 400 }); }

  const removed = await removeCustomSubject({
    section: asSection(body.section),
    className: body.class ?? body.className,
    name: body.name,
  });
  if (!removed.ok) return NextResponse.json({ error: removed.error }, { status: 400 });
  return NextResponse.json({ message: 'Subject removed' });
}
