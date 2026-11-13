import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import Notification from '@/models/Notification';

// GET /api/principal/notifications — messages the principal has sent to students
export async function GET() {
  const session = await auth();
  if (session?.user?.role !== 'principal') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await dbConnect();
  const notifications = await Notification.find({ sentBy: session.user.id })
    .sort({ createdAt: -1 })
    .lean();
  return NextResponse.json({ notifications: JSON.parse(JSON.stringify(notifications)) });
}

// POST /api/principal/notifications — broadcast a message to every student's
// portal. targetClass is left unset so the student feed delivers it school-wide.
export async function POST(req: NextRequest) {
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

  const { title, message } = body;
  if (!title?.trim() || !message?.trim()) {
    return NextResponse.json({ error: 'Title and message are required' }, { status: 400 });
  }

  await dbConnect();

  const notification = await Notification.create({
    title: title.trim(),
    message: message.trim(),
    targetRole: 'student',
    sentBy: session.user.id,
    readBy: [],
  });

  return NextResponse.json({ notification: JSON.parse(JSON.stringify(notification)) });
}
