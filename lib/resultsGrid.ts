import dbConnect from '@/lib/dbConnect';
import Student from '@/models/Student';
import Result from '@/models/Result';
import CustomSubject from '@/models/CustomSubject';
import HiddenSubject from '@/models/HiddenSubject';
import ClassSignature from '@/models/ClassSignature';
import { calculateGrade } from '@/lib/grading';
import { getSubjectsForClass, type Section } from '@/lib/subjects';

export type SignatureType = 'formMasterSignature' | 'principalSignature' | 'schoolStamp';
const SIGNATURE_TYPES: SignatureType[] = ['formMasterSignature', 'principalSignature', 'schoolStamp'];

/** _id of every student in a section + class (loose class-name match). */
async function getClassStudentIds(section: Section, className: string): Promise<any[]> {
  const all = (await Student.find({}, 'currentClass section').lean()) as any[];
  return all
    .filter((s) => (s.section || 'college') === section && normalise(s.currentClass) === normalise(className))
    .map((s) => s._id);
}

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
  /** Signatures/stamp uploaded once for this whole class + term + session, if any. */
  signatures: { formMasterSignature: string; principalSignature: string; schoolStamp: string };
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

  // Subjects staff have removed from this class — filtered out of the grid entirely,
  // even canonical ones and ones that already have saved scores.
  const hiddenDocs = (await HiddenSubject.find({ section }).lean()) as any[];
  const hiddenSet = new Set(
    hiddenDocs
      .filter((h) => normalise(h.className) === normalise(className))
      .map((h) => h.name as string),
  );

  // Self-heal: scrub any EMPTY entries of removed subjects still lingering on results
  // (e.g. from before they were removed), so a removed subject fully disappears from
  // report cards and broadsheet. Only touches entries with nothing recorded.
  if (hiddenSet.size > 0) {
    await Result.updateMany(
      { student: { $in: ids } },
      { $pull: { subjects: { subjectName: { $in: [...hiddenSet] }, total: { $lte: 0 }, isCbt: { $ne: true } } } },
    );
  }

  // Columns = canonical subjects for the class, then staff-added custom subjects,
  // then any extra subject names that already have saved scores for THIS term/session
  // (renamed/legacy subjects), so nothing a student has been scored on is ever hidden —
  // except subjects staff explicitly removed, which never appear.
  const canonical = getSubjectsForClass(className);
  const seen = new Set<string>();
  const subjects: string[] = [];
  const pushSubject = (name: string) => {
    if (name && !seen.has(name) && !hiddenSet.has(name)) { seen.add(name); subjects.push(name); }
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

  const sigDoc = (await ClassSignature.findOne({
    section,
    className: className.trim(),
    term,
    session,
  }).lean()) as any;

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
    signatures: {
      formMasterSignature: sigDoc?.formMasterSignature || '',
      principalSignature: sigDoc?.principalSignature || '',
      schoolStamp: sigDoc?.schoolStamp || '',
    },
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
    // Adding a subject un-hides it, in case it was previously removed.
    await HiddenSubject.deleteOne({ section: opts.section, className, name });
    return { ok: true };
  } catch (err: any) {
    // Duplicate key just means it already exists — treat as success.
    if (err?.code === 11000) return { ok: true };
    return { ok: false, error: err?.message ?? 'Failed to add subject' };
  }
}

/**
 * Remove a subject from a class's grid. A staff-added custom subject is deleted outright;
 * a built-in (canonical) subject can't be deleted, so it is recorded as hidden instead.
 * Either way the column stops showing in the grid. Saved scores are never touched.
 */
export async function removeCustomSubject(opts: {
  section: Section;
  className: string;
  name: string;
}): Promise<{ ok: boolean; error?: string }> {
  await dbConnect();
  const className = (opts.className || '').trim();
  const name = (opts.name || '').trim();
  if (!name || !className) return { ok: true };

  // Only subjects with nothing recorded may be removed. Refuse if any student in the
  // class has a saved score for this subject in ANY term/session.
  const ids = await getClassStudentIds(opts.section, className);
  const scored = await Result.findOne({
    student: { $in: ids },
    subjects: {
      $elemMatch: {
        subjectName: name,
        $or: [{ total: { $gt: 0 } }, { isCbt: true }],
      },
    },
  }).lean();
  if (scored) {
    return {
      ok: false,
      error: `"${name}" has recorded scores, so it can't be removed. Only subjects with nothing recorded can be removed.`,
    };
  }

  await CustomSubject.deleteOne({ section: opts.section, className, name });
  // Also record it as hidden so canonical subjects (not stored anywhere) stay removed.
  await HiddenSubject.updateOne(
    { section: opts.section, className, name },
    { $setOnInsert: { section: opts.section, className, name } },
    { upsert: true },
  );
  // Scrub the (empty) subject from every result in the class so it disappears
  // everywhere in the backend — broadsheet, report cards and totals alike. Safe
  // because we only reach here when nothing has been recorded in the subject.
  await Result.updateMany(
    { student: { $in: ids } },
    { $pull: { subjects: { subjectName: name } } },
  );
  return { ok: true };
}

/**
 * Save a single signature/stamp for a whole class + term + session: store it so it
 * persists and is picked up by future saves, then stamp it onto every result that
 * already exists for the class. Returns how many existing results were updated.
 */
export async function saveClassSignature(opts: {
  section: Section;
  className: string;
  term: string;
  session: string;
  type: SignatureType;
  url: string;
}): Promise<{ ok: boolean; updated: number }> {
  await dbConnect();
  const className = (opts.className || '').trim();

  await ClassSignature.updateOne(
    { section: opts.section, className, term: opts.term, session: opts.session },
    { $set: { [opts.type]: opts.url } },
    { upsert: true },
  );

  const ids = await getClassStudentIds(opts.section, className);
  const res = await Result.updateMany(
    { student: { $in: ids }, term: opts.term, session: opts.session },
    { $set: { [opts.type]: opts.url } },
  );
  return { ok: true, updated: (res as any).modifiedCount ?? 0 };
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
  section?: Section;
  className?: string;
}): Promise<{ results: BulkSaveResult[] }> {
  const { term, session, edits } = opts;
  await dbConnect();

  // If this class has signatures uploaded once for the whole class, carry them onto
  // each saved result that doesn't already have its own — so new results are signed too.
  let classSig: any = null;
  if (opts.section && opts.className) {
    classSig = await ClassSignature.findOne({
      section: opts.section,
      className: opts.className.trim(),
      term,
      session,
    }).lean();
  }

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

      // Fill in any class-wide signature this result doesn't already carry.
      const sigSet: Record<string, string> = {};
      if (classSig) {
        for (const t of SIGNATURE_TYPES) {
          if (classSig[t] && !existing?.[t]) sigSet[t] = classSig[t];
        }
      }

      await Result.findOneAndUpdate(
        { student: edit.studentId, term, session },
        {
          $set: { subjects: subjectsArr, gpa, ...sigSet },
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
