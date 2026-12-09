import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import cloudinary from '@/lib/cloudinary';
import { saveClassSignature, type SignatureType } from '@/lib/resultsGrid';
import type { Section } from '@/lib/subjects';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

const ROLE = 'principal';
const ALLOWED: SignatureType[] = ['formMasterSignature', 'principalSignature', 'schoolStamp'];

// POST /api/principal/results/signatures
// Uploads ONE signature/stamp for a whole class + term + session (not per student).
// Body: multipart/form-data with fields: file, type, section, class, term, session.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || (session.user as any).role !== ROLE) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const form = await req.formData();
    const file = form.get('file') as File | null;
    const type = form.get('type') as string;
    const section: Section = form.get('section') === 'science' ? 'science' : 'college';
    const className = ((form.get('class') as string) || '').trim();
    const term = (form.get('term') as string) || '';
    const termSession = (form.get('session') as string) || '';

    if (!file || !ALLOWED.includes(type as SignatureType) || !className || !term || !termSession) {
      return NextResponse.json({ error: 'Missing or invalid fields' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const slug = `class_${section}_${className}_${term}_${termSession}_${type}`.replace(/[^a-zA-Z0-9]+/g, '_');

    const uploaded = await new Promise<{ secure_url: string }>((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        { folder: 'crescent-college/signatures', public_id: slug, overwrite: true },
        (err, result) => {
          if (err || !result) return reject(err ?? new Error('Upload failed'));
          resolve({ secure_url: result.secure_url });
        },
      ).end(buffer);
    });

    const saved = await saveClassSignature({
      section,
      className,
      term,
      session: termSession,
      type: type as SignatureType,
      url: uploaded.secure_url,
    });

    return NextResponse.json({ url: uploaded.secure_url, updated: saved.updated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Upload failed' }, { status: 500 });
  }
}
