import { TEST_1_DATA } from './test1';
import { TEST_2_DATA } from './test2';
import type { PaperId, QuestionExplanation, TestData, TestId } from '../types/exam';

export const TESTS: Record<TestId, TestData> = {
  1: TEST_1_DATA,
  2: TEST_2_DATA,
};

export interface UnifiedQuestionMeta {
  id: string;
  testId: TestId;
  paper: PaperId;
  partNumber: number;
  partLabel: string;
  number: number;
  promptPreview: string;
  explanation: QuestionExplanation;
}

export function normalizeTextAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[£$]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\.$/, '');
}

export function isTextAnswerCorrect(userInput: string, acceptedAnswers: string[]): boolean {
  const normUser = normalizeTextAnswer(userInput);
  if (!normUser) return false;
  return acceptedAnswers.some((acc) => {
    const normAcc = normalizeTextAnswer(acc);
    if (normUser === normAcc) return true;
    // Allow 6:15 vs 6.15 and remove spaces in phone numbers
    if (normUser.replace(/:/g, '.') === normAcc.replace(/:/g, '.')) return true;
    if (normUser.replace(/\s/g, '') === normAcc.replace(/\s/g, '')) return true;
    return false;
  });
}

function collectTestQuestions(t: TestData): UnifiedQuestionMeta[] {
  const list: UnifiedQuestionMeta[] = [];

  t.rw.part1.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 1,
      partLabel: 'R&W Part 1 (Notices)',
      number: q.number,
      promptPreview: q.statement,
      explanation: q,
    })
  );
  t.rw.part2.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 2,
      partLabel: 'R&W Part 2 (Vocabulary)',
      number: q.number,
      promptPreview: q.prompt,
      explanation: q,
    })
  );
  t.rw.part3Short.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 3,
      partLabel: 'R&W Part 3 (Conversations)',
      number: q.number,
      promptPreview: q.prompt,
      explanation: q,
    })
  );
  t.rw.part3Dialogue.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 3,
      partLabel: 'R&W Part 3 (Dialogue)',
      number: q.number,
      promptPreview: `Hội thoại câu ${q.number} (${t.rw.part3Dialogue.speakerB})`,
      explanation: q,
    })
  );
  t.rw.part4.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 4,
      partLabel: 'R&W Part 4 (Reading R/W/DS)',
      number: q.number,
      promptPreview: q.statement,
      explanation: q,
    })
  );
  t.rw.part5.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 5,
      partLabel: 'R&W Part 5 (Grammar Cloze)',
      number: q.number,
      promptPreview: q.prompt,
      explanation: q,
    })
  );
  t.rw.part6.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 6,
      partLabel: 'R&W Part 6 (Word Spelling)',
      number: q.number,
      promptPreview: q.clue,
      explanation: q,
    })
  );
  t.rw.part7.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 7,
      partLabel: 'R&W Part 7 (Open Cloze)',
      number: q.number,
      promptPreview: `Điền 1 từ ô (${q.number})`,
      explanation: q,
    })
  );
  t.rw.part8.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'rw',
      partNumber: 8,
      partLabel: 'R&W Part 8 (Info Transfer)',
      number: q.number,
      promptPreview: q.label,
      explanation: q,
    })
  );
  t.listening.part1.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'listening',
      partNumber: 1,
      partLabel: 'Listening Part 1 (Pictures)',
      number: q.number,
      promptPreview: q.prompt,
      explanation: q,
    })
  );
  t.listening.part2.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'listening',
      partNumber: 2,
      partLabel: 'Listening Part 2 (Matching)',
      number: q.number,
      promptPreview: `${q.leftItem} → ?`,
      explanation: q,
    })
  );
  t.listening.part3.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'listening',
      partNumber: 3,
      partLabel: 'Listening Part 3 (MCQ)',
      number: q.number,
      promptPreview: q.prompt,
      explanation: q,
    })
  );
  t.listening.part4.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'listening',
      partNumber: 4,
      partLabel: 'Listening Part 4 (Form)',
      number: q.number,
      promptPreview: q.label,
      explanation: q,
    })
  );
  t.listening.part5.questions.forEach((q) =>
    list.push({
      id: q.id,
      testId: t.id,
      paper: 'listening',
      partNumber: 5,
      partLabel: 'Listening Part 5 (Form)',
      number: q.number,
      promptPreview: q.label,
      explanation: q,
    })
  );

  return list;
}

export const ALL_QUESTIONS: UnifiedQuestionMeta[] = [
  ...collectTestQuestions(TEST_1_DATA),
  ...collectTestQuestions(TEST_2_DATA),
];

export const QUESTION_BY_ID: Record<string, UnifiedQuestionMeta> = Object.fromEntries(
  ALL_QUESTIONS.map((q) => [q.id, q])
);
