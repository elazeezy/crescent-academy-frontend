// Extremely forgiving parser for teacher/admin bulk-pasted objective questions.
//
// Goal: however a teacher marks the correct answer, it should "just work" as
// long as the answer is indicated *somehow*. Supported ways to mark the right
// option (any one is enough):
//   • a * or ** before the letter      →  *C. Abuja   /  **C. Abuja
//   • a * or ** before/around the text →  C. *Abuja   /  C. **Abuja**
//   • a trailing marker on the option  →  C. Abuja (correct) / [ans] / ✓ / √ / <-
//   • an answer line under the question→  Answer: C   /  Ans - C  /  The answer is C
//   • an answer line giving the text   →  Answer: Abuja
//   • a trailing answer key block      →  Answers:\n1. C\n2) B\n3 - D
// Options may be written A. / A) / (A) / A - / A:  and questions 1. / 1) / 1 / Q1.

export interface ParsedQuestion {
  text: string;
  options: string[];
  correctIndex: number;
}

type Draft = {
  number: number;
  text: string;
  options: string[];
  correctIndex: number | null;
  // An answer given as free text ("Answer: Abuja") that we resolve against the
  // option list once the question's options are all collected.
  pendingAnswerText?: string;
  // A letter answer tucked onto the question line ("... ? (Ans: C)"), applied
  // once the options are known.
  inlineLetter?: number;
};

const letterToIndex = (ch: string) => ch.toUpperCase().charCodeAt(0) - 65;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Trailing "this is the correct one" markers on an option line.
const CORRECT_TRAIL =
  /[\s]*(?:\*{1,2}|#|\(?\s*(?:correct(?:\s*answer)?|answer|ans|right|key)\s*\)?|\[?\s*(?:correct|answer|ans|right|key)\s*\]?|✓|✔|√|<-{1,2}|←|=>|<=)[\s]*$/i;
// Leading markers before the option letter.
const LEAD_STAR = /^\*{1,2}\s*/;

export function parseBulkQuestions(bulkText: string): { questions: ParsedQuestion[]; error?: string } {
  const rawLines = (bulkText || '').replace(/\r/g, '').split('\n').map((l) => l.trim());

  // ── Pass 1: lift out a trailing answer-key block so its entries aren't read
  // as options/questions. Entries like "1. C", "2) B", "3 - D", "4: A".
  const answerKey: Record<number, string> = {};
  const keptLines: string[] = [];
  const keyHeaderRe = /^(answers|answer\s*key|key|solutions?)\s*[:.]?\s*$/i;
  const keyEntryRe = /^(\d+)\s*[.):=\-]?\s*\(?([A-Za-z])\)?\.?\s*$/;
  let inKeySection = false;
  for (const line of rawLines) {
    if (!line) continue;
    if (keyHeaderRe.test(line)) { inKeySection = true; continue; }
    const m = line.match(keyEntryRe);
    // Only treat "N X" as a key entry once we're clearly past the questions
    // (an "Answers:" header seen) OR the whole line is just number + one letter.
    if (m && (inKeySection || /^\d+\s*[.):=\-]?\s*\(?[A-Za-z]\)?\.?$/.test(line))) {
      answerKey[Number(m[1])] = m[2];
      continue;
    }
    keptLines.push(line);
  }

  const parsed: Draft[] = [];
  let current: Draft | null = null;

  const resolvePendingText = (q: Draft) => {
    if (q.correctIndex !== null || !q.pendingAnswerText) return;
    const target = norm(q.pendingAnswerText);
    if (!target) return;
    const exact = q.options.findIndex((o) => norm(o) === target);
    const idx = exact >= 0 ? exact : q.options.findIndex((o) => norm(o).includes(target) || target.includes(norm(o)));
    if (idx >= 0) q.correctIndex = idx;
  };

  const pushCurrent = (): string | null => {
    if (!current) return null;
    resolvePendingText(current);
    if (!current.text || current.options.length < 2) {
      return `Question ${current.number} ("${(current.text || 'untitled').slice(0, 40)}") needs a question and at least 2 options.`;
    }
    parsed.push(current);
    current = null;
    return null;
  };

  for (const original of keptLines) {
    // Handle a whole line wrapped in markdown bold (often the correct option).
    let line = original;
    let boldWrapped = false;
    if (/^\*\*[\s\S]*\*\*$/.test(line)) { boldWrapped = true; line = line.replace(/^\*\*/, '').replace(/\*\*$/, '').trim(); }

    const qMatch = line.match(/^(?:q(?:uestion)?[\s.:)]*)?(\d+)[.):]?\s+(.+)$/i);
    const optMatch = line.match(/^(\*{0,2})\(?([A-Za-z])\)?\s*[.):\-]\s+?(.+)$/);
    const ansMatch = line.match(/^(?:the\s+)?(?:correct\s+)?(?:ans(?:wer)?|option|correct|key|soln?|solution)\b\s*(?:is\s*)?[:=.\-\s]\s*(.+?)\.?$/i);

    // 1) A dedicated answer line ("Answer: C" or "Answer: Abuja").
    if (ansMatch && current && !optMatch) {
      const val = ansMatch[1].trim();
      const asLetter = val.match(/^\(?([A-Za-z])\)?\.?$/);
      if (asLetter) {
        const idx = letterToIndex(asLetter[1]);
        if (idx >= 0 && idx < current.options.length) current.correctIndex = idx;
      } else {
        current.pendingAnswerText = val; // resolved against option text later
        resolvePendingText(current);
      }
      continue;
    }

    // 2) An option line.
    if (optMatch && current) {
      let star = optMatch[1].length > 0 || boldWrapped;
      let optText = optMatch[3].trim();
      if (!star && (CORRECT_TRAIL.test(optText) || LEAD_STAR.test(optText))) star = true;
      optText = optText.replace(CORRECT_TRAIL, '').replace(LEAD_STAR, '').replace(/\*+$/, '').trim();
      if (star && optText) current.correctIndex = current.options.length;
      if (optText) current.options.push(optText);
      continue;
    }

    // 3) A new question line.
    if (qMatch && !optMatch) {
      const err = pushCurrent();
      if (err) return { questions: [], error: err };
      let text = qMatch[2].trim();
      // Pull an answer tucked onto the question line, e.g. "... ? (Ans: C)".
      let inlineLetter: number | undefined;
      const inlineAns = text.match(/[([]?\s*(?:ans(?:wer)?|correct)\s*[:=\-]?\s*\(?([A-Za-z])\)?\s*[)\]]?\.?$/i);
      if (inlineAns) { inlineLetter = letterToIndex(inlineAns[1]); text = text.replace(inlineAns[0], '').trim(); }
      current = { number: Number(qMatch[1]), text, options: [], correctIndex: null, inlineLetter };
      continue;
    }

    // 4) Otherwise it's a wrapped continuation of the current question text.
    if (current && current.options.length === 0) {
      current.text = `${current.text} ${line}`.trim();
    }
  }
  const tailErr = pushCurrent();
  if (tailErr) return { questions: [], error: tailErr };

  if (parsed.length === 0) {
    return { questions: [], error: 'No questions could be read. Check the format against the example.' };
  }

  // Apply inline letter answers and the trailing answer key to anything still unmarked.
  for (const q of parsed) {
    if (q.correctIndex === null && typeof q.inlineLetter === 'number') {
      if (q.inlineLetter >= 0 && q.inlineLetter < q.options.length) q.correctIndex = q.inlineLetter;
    }
    if (q.correctIndex === null && answerKey[q.number] !== undefined) {
      const idx = letterToIndex(answerKey[q.number]);
      if (idx >= 0 && idx < q.options.length) q.correctIndex = idx;
    }
  }

  const missing = parsed.filter((q) => q.correctIndex === null).map((q) => q.number);
  if (missing.length) {
    return {
      questions: [],
      error: `Mark the correct option for question${missing.length > 1 ? 's' : ''} ${missing.join(', ')} — e.g. put a * before the right option, or add an "Answer: C" line.`,
    };
  }

  return {
    questions: parsed.map((q) => ({ text: q.text, options: q.options, correctIndex: q.correctIndex as number })),
  };
}
