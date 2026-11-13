import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import Exam from '@/models/Exam';

// GET /api/principal/exams — all exams across every teacher/section, optionally
// filtered by status. School-wide oversight, same reach as the admin list.
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== 'principal') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');

  await dbConnect();
  const query: any = {};
  if (status) query.status = status;

  const exams = await Exam.find(query)
    .select('-questions.correctIndex')
    .populate('createdBy', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ exams });
}
