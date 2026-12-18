import type {
  ChoiceOption,
  NoticeItem,
  Part1Question,
  Part6Question,
  MCQQuestion,
  QuestionExplanation,
  TestData,
  TestId,
} from '../types/exam';

export interface ShuffledChoice {
  displayLetter: string;
  canonicalLetter: string;
  text: string;
  image?: string;
}

export interface ShuffledNotice extends NoticeItem {
  displayLetter: string;
  canonicalLetter: string;
}

export interface ShuffledExamPart1 {
  instructions: string;
  example: { statement: string; displayAnswer: string };
  notices: ShuffledNotice[];
  questions: (Part1Question & { displayNumber: number })[];
  canonicalToDisplay: Record<string, string>;
}

export interface ShuffledExamMCQ {
  id: string;
  canonicalNumber: number;
  displayNumber: number;
  prompt: string;
  correctLetter: string;
  explanation: QuestionExplanation;
  options: ShuffledChoice[];
}

export interface ShuffledExamPart3Dialogue {
  instructions: string;
  speakerA: string;
  speakerB: string;
  lines: {
    speaker: string;
    text?: string;
    questionNumber?: number;
    exampleDisplayLetter?: string;
  }[];
  options: ShuffledChoice[];
  canonicalToDisplay: Record<string, string>;
  questions: (QuestionExplanation & { id: string; number: number; correctLetter: string })[];
}

export interface ShuffledExamPart4 {
  title: string;
  intro: string;
  paragraphs: string[];
  example: { number: number; statement: string; answer: string };
  questions: (QuestionExplanation & {
    id: string;
    canonicalNumber: number;
    displayNumber: number;
    statement: string;
    correctLetter: 'A' | 'B' | 'C';
  })[];
}

export interface ShuffledExamPart5 {
  title: string;
  intro: string;
  paragraphs: string[];
  example: { number: number; answerWord: string };
  questions: ShuffledExamMCQ[];
}

export interface ShuffledExamPart2Matching {
  audioSrc: string;
  instructions: string;
  example: { left: string; displayRightLetter: string; rightLabel: string };
  leftHeader: string;
  rightHeader: string;
  rightOptions: ShuffledChoice[];
  canonicalToDisplay: Record<string, string>;
  transcript: { speaker: string; text: string; highlight?: boolean }[];
  questions: (QuestionExplanation & {
    id: string;
    number: number;
    leftItem: string;
    correctLetter: string;
  })[];
}

export interface ShuffledExamData {
  testId: TestId | 'mix';
  seed: number;
  rw: {
    part1: ShuffledExamPart1;
    part2: {
      instructions: string;
      topicVi: string;
      example: { prompt: string; answerText: string };
      questions: ShuffledExamMCQ[];
    };
    part3Short: {
      instructions: string;
      example: { prompt: string; answerText: string };
      questions: ShuffledExamMCQ[];
    };
    part3Dialogue: ShuffledExamPart3Dialogue;
    part4: ShuffledExamPart4;
    part5: ShuffledExamPart5;
    part6: {
      instructions: string;
      topicVi: string;
      example: { clue: string; firstLetter: string; answer: string };
      questions: (Part6Question & { displayNumber: number })[];
    };
    part7: TestData['rw']['part7'];
    part8: TestData['rw']['part8'];
    part9: TestData['rw']['part9'];
  };
  listening: {
    part1: {
      audioSrc: string;
      instructions: string;
      example: { prompt: string; answer: string };
      transcript: TestData['listening']['part1']['transcript'];
      questions: ShuffledExamMCQ[];
    };
    part2: ShuffledExamPart2Matching;
    part3: {
      audioSrc: string;
      instructions: string;
      example: { prompt: string; answer: string };
      transcript: TestData['listening']['part3']['transcript'];
      questions: ShuffledExamMCQ[];
    };
    part4: TestData['listening']['part4'];
    part5: TestData['listening']['part5'];
  };
  navigatorItems: {
    id: string;
    paper: 'rw' | 'listening';
    partNumber: number;
    displayLabel: string;
  }[];
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const LETTERS_3 = ['A', 'B', 'C'] as const;
const LETTERS_8 = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

function shuffleMcqOptions(options: ChoiceOption[]): ShuffledChoice[] {
  const shuffled = shuffleArray(options);
  return shuffled.map((opt, idx) => ({
    displayLetter: LETTERS_3[idx] || opt.letter,
    canonicalLetter: opt.letter,
    text: opt.text,
    image: opt.image,
  }));
}

function buildShuffledMcqList(
  questions: MCQQuestion[],
  options: { shuffleQuestions: boolean; startNumber: number }
): ShuffledExamMCQ[] {
  const ordered = options.shuffleQuestions ? shuffleArray(questions) : [...questions];
  return ordered.map((q, idx) => ({
    id: q.id,
    canonicalNumber: q.number,
    displayNumber: options.shuffleQuestions ? options.startNumber + idx : q.number,
    prompt: q.prompt,
    correctLetter: q.correctLetter,
    explanation: q,
    options: shuffleMcqOptions(q.options),
  }));
}

function assembleShuffledFromParts(
  source: {
    testId: TestId | 'mix';
    rw: TestData['rw'];
    listening: TestData['listening'];
  },
  seed = Date.now()
): ShuffledExamData {
  // 1. R&W Part 1: shuffle 8 notices (A-H) & shuffle 5 questions (keep Example 0 remapped)
  const shuffledNoticesRaw = shuffleArray(source.rw.part1.notices);
  const p1CanonicalToDisplay: Record<string, string> = {};
  const p1Notices: ShuffledNotice[] = shuffledNoticesRaw.map((n, idx) => {
    const displayLetter = LETTERS_8[idx] || n.letter;
    p1CanonicalToDisplay[n.letter] = displayLetter;
    return {
      ...n,
      displayLetter,
      canonicalLetter: n.letter,
    };
  });
  const p1Questions = shuffleArray(source.rw.part1.questions).map((q, idx) => ({
    ...q,
    displayNumber: 1 + idx,
  }));

  // 2. R&W Part 2 (Q6-10): shuffle questions + 3 options each
  const p2Questions = buildShuffledMcqList(source.rw.part2.questions, {
    shuffleQuestions: true,
    startNumber: 6,
  });
  const p2ExampleAns =
    source.rw.part2.example.options.find((o) => o.letter === source.rw.part2.example.answer)?.text ||
    source.rw.part2.example.answer;

  // 3A. R&W Part 3 Short (Q11-15): shuffle questions + 3 options each
  const p3ShortQuestions = buildShuffledMcqList(source.rw.part3Short.questions, {
    shuffleQuestions: true,
    startNumber: 11,
  });
  const p3ExampleAns =
    source.rw.part3Short.example.options.find((o) => o.letter === source.rw.part3Short.example.answer)?.text ||
    source.rw.part3Short.example.answer;

  // 3B. R&W Part 3 Dialogue (Q16-20): keep conversation lines in order, shuffle 8 option bank A-H
  const p3DlgShuffled = shuffleArray(source.rw.part3Dialogue.options);
  const p3DlgMap: Record<string, string> = {};
  const p3DlgOptions: ShuffledChoice[] = p3DlgShuffled.map((opt, idx) => {
    const displayLetter = LETTERS_8[idx] || opt.letter;
    p3DlgMap[opt.letter] = displayLetter;
    return {
      displayLetter,
      canonicalLetter: opt.letter,
      text: opt.text,
    };
  });
  const p3DlgLines = source.rw.part3Dialogue.lines.map((l) => ({
    speaker: l.speaker,
    text: l.text,
    questionNumber: l.questionNumber,
    exampleDisplayLetter: l.exampleLetter ? p3DlgMap[l.exampleLetter] || l.exampleLetter : undefined,
  }));

  // 4. R&W Part 4 (Q21-27): keep passage, shuffle question order (A Right / B Wrong / C Doesn't say stay fixed)
  const p4Questions = shuffleArray(source.rw.part4.questions).map((q, idx) => ({
    ...q,
    canonicalNumber: q.number,
    displayNumber: 21 + idx,
  }));

  // 5. R&W Part 5 (Q28-35): keep blanks aligned with passage, shuffle 3 options per question
  const p5Questions = buildShuffledMcqList(source.rw.part5.questions, {
    shuffleQuestions: false,
    startNumber: 28,
  });
  const p5ExampleWord =
    source.rw.part5.example.options.find((o) => o.letter === source.rw.part5.example.answer)?.text ||
    source.rw.part5.example.answer;

  // 6. R&W Part 6 (Q36-40): shuffle spelling clues
  const p6Questions = shuffleArray(source.rw.part6.questions).map((q, idx) => ({
    ...q,
    displayNumber: 36 + idx,
  }));

  // Listening Part 1 (Q1-5): MUST preserve audio playback order 1..5, shuffle picture choices A/B/C!
  const l1Questions = buildShuffledMcqList(source.listening.part1.questions, {
    shuffleQuestions: false,
    startNumber: 1,
  });

  // Listening Part 2 (Q6-10): preserve audio order 6..10, shuffle 8 right options A-H!
  const l2Shuffled = shuffleArray(source.listening.part2.rightOptions);
  const l2Map: Record<string, string> = {};
  const l2Options: ShuffledChoice[] = l2Shuffled.map((opt, idx) => {
    const displayLetter = LETTERS_8[idx] || opt.letter;
    l2Map[opt.letter] = displayLetter;
    return {
      displayLetter,
      canonicalLetter: opt.letter,
      text: opt.text,
    };
  });

  // Listening Part 3 (Q11-15): preserve audio playback order 11..15, shuffle 3 choices A/B/C!
  const l3Questions = buildShuffledMcqList(source.listening.part3.questions, {
    shuffleQuestions: false,
    startNumber: 11,
  });

  const navigatorItems: ShuffledExamData['navigatorItems'] = [
    ...p1Questions.map((q) => ({ id: q.id, paper: 'rw' as const, partNumber: 1, displayLabel: String(q.displayNumber) })),
    ...p2Questions.map((q) => ({ id: q.id, paper: 'rw' as const, partNumber: 2, displayLabel: String(q.displayNumber) })),
    ...p3ShortQuestions.map((q) => ({
      id: q.id,
      paper: 'rw' as const,
      partNumber: 3,
      displayLabel: String(q.displayNumber),
    })),
    ...source.rw.part3Dialogue.questions.map((q) => ({
      id: q.id,
      paper: 'rw' as const,
      partNumber: 3,
      displayLabel: String(q.number),
    })),
    ...p4Questions.map((q) => ({ id: q.id, paper: 'rw' as const, partNumber: 4, displayLabel: String(q.displayNumber) })),
    ...p5Questions.map((q) => ({ id: q.id, paper: 'rw' as const, partNumber: 5, displayLabel: String(q.displayNumber) })),
    ...p6Questions.map((q) => ({ id: q.id, paper: 'rw' as const, partNumber: 6, displayLabel: String(q.displayNumber) })),
    ...source.rw.part7.questions.map((q) => ({
      id: q.id,
      paper: 'rw' as const,
      partNumber: 7,
      displayLabel: String(q.number),
    })),
    ...source.rw.part8.questions.map((q) => ({
      id: q.id,
      paper: 'rw' as const,
      partNumber: 8,
      displayLabel: String(q.number),
    })),
    ...l1Questions.map((q) => ({
      id: q.id,
      paper: 'listening' as const,
      partNumber: 1,
      displayLabel: `N${q.displayNumber}`,
    })),
    ...source.listening.part2.questions.map((q) => ({
      id: q.id,
      paper: 'listening' as const,
      partNumber: 2,
      displayLabel: `N${q.number}`,
    })),
    ...l3Questions.map((q) => ({
      id: q.id,
      paper: 'listening' as const,
      partNumber: 3,
      displayLabel: `N${q.displayNumber}`,
    })),
    ...source.listening.part4.questions.map((q) => ({
      id: q.id,
      paper: 'listening' as const,
      partNumber: 4,
      displayLabel: `N${q.number}`,
    })),
    ...source.listening.part5.questions.map((q) => ({
      id: q.id,
      paper: 'listening' as const,
      partNumber: 5,
      displayLabel: `N${q.number}`,
    })),
  ];

  return {
    testId: source.testId,
    seed,
    rw: {
      part1: {
        instructions: source.rw.part1.instructions,
        example: {
          statement: source.rw.part1.example.statement,
          displayAnswer:
            p1CanonicalToDisplay[source.rw.part1.example.answer] || source.rw.part1.example.answer,
        },
        notices: p1Notices,
        questions: p1Questions,
        canonicalToDisplay: p1CanonicalToDisplay,
      },
      part2: {
        instructions: source.rw.part2.instructions,
        topicVi: source.rw.part2.topicVi,
        example: { prompt: source.rw.part2.example.prompt, answerText: p2ExampleAns },
        questions: p2Questions,
      },
      part3Short: {
        instructions: source.rw.part3Short.instructions,
        example: { prompt: source.rw.part3Short.example.prompt, answerText: p3ExampleAns },
        questions: p3ShortQuestions,
      },
      part3Dialogue: {
        instructions: source.rw.part3Dialogue.instructions,
        speakerA: source.rw.part3Dialogue.speakerA,
        speakerB: source.rw.part3Dialogue.speakerB,
        lines: p3DlgLines,
        options: p3DlgOptions,
        canonicalToDisplay: p3DlgMap,
        questions: source.rw.part3Dialogue.questions,
      },
      part4: {
        title: source.rw.part4.title,
        intro: source.rw.part4.intro,
        paragraphs: source.rw.part4.paragraphs,
        example: source.rw.part4.example,
        questions: p4Questions,
      },
      part5: {
        title: source.rw.part5.title,
        intro: source.rw.part5.intro,
        paragraphs: source.rw.part5.paragraphs,
        example: { number: source.rw.part5.example.number, answerWord: p5ExampleWord },
        questions: p5Questions,
      },
      part6: {
        instructions: source.rw.part6.instructions,
        topicVi: source.rw.part6.topicVi,
        example: source.rw.part6.example,
        questions: p6Questions,
      },
      part7: source.rw.part7,
      part8: source.rw.part8,
      part9: source.rw.part9,
    },
    listening: {
      part1: {
        audioSrc: source.listening.part1.audioSrc,
        instructions: source.listening.part1.instructions,
        example: source.listening.part1.example,
        transcript: source.listening.part1.transcript,
        questions: l1Questions,
      },
      part2: {
        audioSrc: source.listening.part2.audioSrc,
        instructions: source.listening.part2.instructions,
        example: {
          left: source.listening.part2.example.left,
          displayRightLetter:
            l2Map[source.listening.part2.example.rightLetter] || source.listening.part2.example.rightLetter,
          rightLabel: source.listening.part2.example.rightLabel,
        },
        leftHeader: source.listening.part2.leftHeader,
        rightHeader: source.listening.part2.rightHeader,
        rightOptions: l2Options,
        canonicalToDisplay: l2Map,
        transcript: source.listening.part2.transcript,
        questions: source.listening.part2.questions,
      },
      part3: {
        audioSrc: source.listening.part3.audioSrc,
        instructions: source.listening.part3.instructions,
        example: source.listening.part3.example,
        transcript: source.listening.part3.transcript,
        questions: l3Questions,
      },
      part4: source.listening.part4,
      part5: source.listening.part5,
    },
    navigatorItems,
  };
}

export function buildShuffledExamData(test: TestData, seed = Date.now()): ShuffledExamData {
  return assembleShuffledFromParts({ testId: test.id, rw: test.rw, listening: test.listening }, seed);
}

/**
 * Builds a randomized 80-question full exam combining Parts across both Test 1 and Test 2,
 * then shuffling questions & answer choices within every part.
 */
export function buildMixedExamData(t1: TestData, t2: TestData, seed = Date.now()): ShuffledExamData {
  const pick = <T,>(a: T, b: T): T => (Math.random() < 0.5 ? a : b);
  // Guarantee we actually draw from both sets instead of picking all 14 parts from the same test
  const rwFlags = shuffleArray([true, false, true, false, true, false, true, false, Math.random() < 0.5]);
  const lFlags = shuffleArray([true, false, true, false, Math.random() < 0.5]);

  return assembleShuffledFromParts(
    {
      testId: 'mix',
      rw: {
        part1: rwFlags[0] ? t1.rw.part1 : t2.rw.part1,
        part2: rwFlags[1] ? t1.rw.part2 : t2.rw.part2,
        part3Short: rwFlags[2] ? t1.rw.part3Short : t2.rw.part3Short,
        part3Dialogue: rwFlags[3] ? t1.rw.part3Dialogue : t2.rw.part3Dialogue,
        part4: rwFlags[4] ? t1.rw.part4 : t2.rw.part4,
        part5: rwFlags[5] ? t1.rw.part5 : t2.rw.part5,
        part6: rwFlags[6] ? t1.rw.part6 : t2.rw.part6,
        part7: rwFlags[7] ? t1.rw.part7 : t2.rw.part7,
        part8: rwFlags[8] ? t1.rw.part8 : t2.rw.part8,
        part9: pick(t1.rw.part9, t2.rw.part9),
      },
      listening: {
        part1: lFlags[0] ? t1.listening.part1 : t2.listening.part1,
        part2: lFlags[1] ? t1.listening.part2 : t2.listening.part2,
        part3: lFlags[2] ? t1.listening.part3 : t2.listening.part3,
        part4: lFlags[3] ? t1.listening.part4 : t2.listening.part4,
        part5: lFlags[4] ? t1.listening.part5 : t2.listening.part5,
      },
    },
    seed
  );
}
