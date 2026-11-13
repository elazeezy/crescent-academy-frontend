import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import User from '@/models/User';
import Teacher from '@/models/Teacher';

export const maxDuration = 30;

// GET /api/principal/teachers — list all teachers
export async function GET() {
  const session = await auth();
  if (session?.user?.role !== 'principal') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await dbConnect();
  try {
    const teachers = await Teacher.find({})
      .populate('user', 'name email')
      .sort({ createdAt: -1 })
      .lean();
    return NextResponse.json({ teachers });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch teachers' }, { status: 500 });
  }
}

// POST /api/principal/teachers — add a teacher account (teachers only; the
// principal cannot create students, admins, or other principals here).
export async function POST(req: Request) {
  const session = await auth();
  if (session?.user?.role !== 'principal') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { name, email, password, assignedClass, subjects, section } = body;

  if (!name?.trim() || !email?.trim()) {
    return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
  }
  if (!assignedClass?.trim()) {
    return NextResponse.json({ error: 'Assigned class is required' }, { status: 400 });
  }
  const finalSection = ['college', 'science'].includes(section) ? section : 'college';

  try {
    await dbConnect();

    const existing = await User.findOne({ email: email.trim().toLowerCase() });
    if (existing) return NextResponse.json({ error: 'Email already registered' }, { status: 409 });

    const finalPassword = password?.trim() || 'Crescent123';

    const newUser = await User.create({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password: finalPassword,
      role: 'teacher',
    });

    try {
      await Teacher.create({
        user: newUser._id,
        section: finalSection,
        assignedClass: assignedClass.trim(),
        subjects: subjects
          ? String(subjects).split(',').map((s: string) => s.trim()).filter(Boolean)
          : [],
      });
    } catch (e) {
      // Roll back the user if the teacher profile failed, so we never leave an
      // orphaned login with no teacher record.
      await User.findByIdAndDelete(newUser._id);
      throw e;
    }

    return NextResponse.json({ success: true, userId: newUser._id.toString(), defaultPassword: password?.trim() ? undefined : finalPassword });
  } catch {
    return NextResponse.json({ error: 'Failed to create teacher' }, { status: 500 });
  }
}
