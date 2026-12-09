import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { loadGrid, bulkSaveGrid } from '@/lib/resultsGrid';
import type { Section } from '@/lib/subjects';

export const dynamic = 'force-dynamic';

const ROLE = 'principal';

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== ROLE) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const section: Section = searchParams.get('section') === 'science' ? 'science' : 'college';
  const className = searchParams.get('class') ? decodeURIComponent(searchParams.get('class') as string) : '';
  const term = searchParams.get('term') || '';
  const termSession = searchParams.get('session') || '';

  if (!className || !term || !termSession) {
    return NextResponse.json({ error: 'section, class, term and session are required' }, { status: 400 });
  }

  try {
    const data = await loadGrid({ section, className, term, session: termSession });
    return NextResponse.json(data);
  } catch (err: any) {
    console.error('grid load error:', err);
    return NextResponse.json({ error: 'Failed to load grid' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== ROLE) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { term, session: termSession, edits, section, class: className } = body;
  if (!term || !termSession || !Array.isArray(edits)) {
    return NextResponse.json({ error: 'term, session and edits[] are required' }, { status: 400 });
  }

  try {
    const result = await bulkSaveGrid({
      term,
      session: termSession,
      edits,
      section: section === 'science' ? 'science' : 'college',
      className,
    });
    return NextResponse.json(result);
  } catch (err: any) {
    console.error('grid save error:', err);
    return NextResponse.json({ error: 'Failed to save grid' }, { status: 500 });
  }
}
