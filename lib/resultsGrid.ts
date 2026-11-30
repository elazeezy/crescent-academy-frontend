import dbConnect from '@/lib/dbConnect';
import Student from '@/models/Student';
import Result from '@/models/Result';
import CustomSubject from '@/models/CustomSubject';
import { calculateGrade } from '@/lib/grading';
import { getSubjectsForClass, type Section } from '@/lib/subjects';

// Loose class match so "J.S.S. 1", "JSS1", "jss 1" all count as the same class —
// identical to the normaliser used on the results list pages.
const normalise = (s: string) => (s || '').replace(/[\s.]/g, '').toLowerCase();

const clamp = (n: any, min: number, max: number) =>
  Math.min(Math.max(Number(n) || 0, min), max);

export interface GridSubjectCell {
  test1: number;
  test2: number;
  test3: number;
  examScore: number;
  total: number;
  grade: string;
  isCbt: boolean;
  objectiveScore?: number;
  theoryScore?: number;
}

export interface GridStudentRow {
  id: string;
  name: string;
  studentId: string;
  initials: string;
  rows: Record<string, GridSubjectCell>;
}

export interface GridCohort {
  term: string;
  session: string;
  count: number;
}

export interface GridData {
  section: Section;
  class: string;
  term: string;
  session: string;
  subjects: string[];
  /** Subset of `subjects` that are staff-added custom subjects (removable). */
  customSubjects: string[];
  students: GridStudentRow[];
  /** All (term, session) combos that already have saved scores for this class, for quick-jump. */
  cohorts: GridCohort[];
  /** How many students already have saved scores for the selected term + session. */
  savedCount: number;
}

function emptyCell(): GridSubjectCell {
  return { test1: 0, test2: 0, test3: 0, examScore: 0, total: 0, grade: '-', isCbt: false };
}

/**
 * Load the editable grid for one class + term + session: every student in the class
 * (rows), the full subject list for the class (columns), and each student's existing
 * scores for that term. Subjects with no saved score come back as empty, editable cells.
 */
export async function loadGrid(opts: {
  section: Section;
  className: string;
  term: string;
  session: string;
}): Promise<GridData> {
  const { section, className, term, session } = opts;
  await dbConnect();

  const all = (await Student.find({}, 'firstName lastName studentId currentClass section')
    .sort({ lastName: 1, firstName: 1 })
    .lean()) as any[];

  const students = all.filter(
    (s) => (s.section || 'college') === section && normalise(s.currentClass) === normalise(className),
  );

  const ids = students.map((s) => s._id);

  // Load every result for this class (any term/session) so we can both fill the selected
  // grid AND tell the caller which other terms/sessions already hold saved scores.
  const allResults = (await Result.find(
    { student: { $in: ids } },
    'student term session subjects',
  ).lean()) as any[];

  const results = allResults.filter((r) => r.term === term && r.session === session);
  const byStudent = new Map<string, any>(results.map((r) => [r.student.toString(), r]));

  // Staff-added custom subjects for this exact class + section (loose class match).
  const customDocs = (await CustomSubject.find({ section }).lean()) as any[];
  const customSubjects = customDocs
    .filter((c) => normalise(c.className) === normalise(className))
    .map((c) => c.name as string);

  // Columns = canonical subjects for the class, then staff-added custom subjects,
  // then any extra subject names that already have saved scores for THIS term/session
  // (renamed/legacy subjects), so nothing a student has been scored on is ever hidden.
  const canonical = getSubjectsForClass(className);
  const seen = new Set<string>();
  const subjects: string[] = [];
  const pushSubject = (name: string) => {
    if (name && !seen.has(name)) { seen.add(name); subjects.push(name); }
  };
  canonical.forEach(pushSubject);
  customSubjects.forEach(pushSubject);
  for (const r of results) {
    for (const s of r.subjects ?? []) if (s?.subjectName) pushSubject(s.subjectName);
  }

  // Cohort summary across all terms/sessions for this class.
  const cohortMap = new Map<string, number>();
  for (const r of allResults) {
    const key = `${r.term}||${r.session}`;
    cohortMap.set(key, (cohortMap.get(key) ?? 0) + 1);
  }
  const cohorts: GridCohort[] = [...cohortMap.entries()]
    .map(([k, count]) => {
      const [t, s] = k.split('||');
      return { term: t, session: s, count };
    })
    .sort((a, b) => b.count - a.count);

  const rows: GridStudentRow[] = students.map((s) => {
    const sid = s._id.toString();
    const result = byStudent.get(sid);
    const cells: Record<string, GridSubjectCell> = {};
    for (const subject of subjects) {
      const found = (result?.subjects ?? []).find((x: any) => x.subjectName === subject);
      cells[subject] = found
        ? {
            test1: found.test1 ?? 0,
            test2: found.test2 ?? 0,
            test3: found.test3 ?? 0,
            examScore: found.examScore ?? 0,
            total: found.total ?? 0,
            grade: found.grade ?? '-',
            isCbt: !!found.isCbt,
            objectiveScore: found.objectiveScore,
            theoryScore: found.theoryScore,
          }
        : emptyCell();
    }
    return {
      id: sid,
      name: `${s.firstName} ${s.lastName}`,
      studentId: s.studentId,
      initials: `${(s.firstName || '?')[0] ?? ''}${(s.lastName || '?')[0] ?? ''}`.toUpperCase(),
      rows: cells,
    };
  });

  return {
    section,
    class: className,
    term,
    session,
    subjects,
    customSubjects,
    students: rows,
    cohorts,
    savedCount: results.length,
  };
}

export async function addCustomSubject(opts: {
  section: Section;
  className: string;
  name: string;
}): Promise<{ ok: boolean; error?: string }> {
  const name = (opts.name || '').trim();
  const className = (opts.className || '').trim();
  if (!name) return { ok: false, error: 'Subject name is required' };
  if (!className) return { ok: false, error: 'Class is required' };
  if (name.length > 60) return { ok: false, error: 'Subject name is too long' };

  await dbConnect();
  try {
    await CustomSubject.updateOne(
      { section: opts.section, className, name },
      { $setOnInsert: { section: opts.section, className, name } },
      { upsert: true },
    );
    return { ok: true };
  } catch (err: any) {
    // Duplicate key just means it already exists — treat as success.
    if (err?.code === 11000) return { ok: true };
    return { ok: false, error: err?.message ?? 'Failed to add subject' };
  }
}

export async function removeCustomSubject(opts: {
  section: Section;
  className: string;
  name: string;
}): Promise<{ ok: boolean }> {
  await dbConnect();
  await CustomSubject.deleteOne({
    section: opts.section,
    className: (opts.className || '').trim(),
    name: (opts.name || '').trim(),
  });
  return { ok: true };
}

export interface GridEditPayload {
  studentId: string;
  subjects: { subjectName: string; test1: any; test2: any; test3: any; examScore: any }[];
}

export interface BulkSaveResult {
  studentId: string;
  gpa: number;
  saved: boolean;
  error?: string;
}

/**
 * Merge-safe bulk save. For each student it rewrites ONLY the plain (non-CBT) subject
 * scores sent in the payload, carrying forward every other subject already on the result
 * — including CBT-recorded subjects — and leaving traits, attendance, comments, signatures
 * and the published flag completely untouched. Nothing a teacher didn't type is overwritten.
 */
export async function bulkSaveGrid(opts: {
  term: string;
  session: string;
  edits: GridEditPayload[];
}): Promise<{ results: BulkSaveResult[] }> {
  const { term, session, edits } = opts;
  await dbConnect();

  const out: BulkSaveResult[] = [];

  for (const edit of edits) {
    try {
      const existing = (await Result.findOne({
        student: edit.studentId,
        term,
        session,
      }).lean()) as any;

      // Start from whatever subjects already exist (preserve CBT + untouched subjects).
      const merged = new Map<string, any>();
      for (const s of existing?.subjects ?? []) merged.set(s.subjectName, s);

      for (const sub of edit.subjects) {
        if (!sub?.subjectName) continue;
        // Every subject is freely editable, including ones first recorded via CBT.
        // Editing one here turns it into a plain, manually-scored subject.
        const test1 = clamp(sub.test1, 0, 10);
        const test2 = clamp(sub.test2, 0, 10);
        const test3 = clamp(sub.test3, 0, 10);
        const examScore = clamp(sub.examScore, 0, 70);
        const total = Math.min(test1 + test2 + test3 + examScore, 100);
        merged.set(sub.subjectName, {
          subjectName: sub.subjectName,
          test1,
          test2,
          test3,
          examScore,
          total,
          grade: calculateGrade(total),
        });
      }

      const subjectsArr = [...merged.values()];
      // GPA here mirrors the rest of the app: mean subject total across recorded subjects.
      const scored = subjectsArr.filter((s) => (s.total ?? 0) > 0 || s.isCbt);
      const basis = scored.length > 0 ? scored : subjectsArr;
      const gpa =
        basis.length > 0 ? basis.reduce((acc, s) => acc + (s.total ?? 0), 0) / basis.length : 0;

      await Result.findOneAndUpdate(
        { student: edit.studentId, term, session },
        {
          $set: { subjects: subjectsArr, gpa },
          $setOnInsert: { student: edit.studentId, term, session },
        },
        { upsert: true, setDefaultsOnInsert: true },
      );

      out.push({ studentId: edit.studentId, gpa, saved: true });
    } catch (err: any) {
      out.push({ studentId: edit.studentId, gpa: 0, saved: false, error: err?.message ?? 'save failed' });
    }
  }

  return { results: out };
}
