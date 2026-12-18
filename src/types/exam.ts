export type TestId = 1 | 2;
export type PaperId = 'rw' | 'listening' | 'speaking';
export type AppTab = 'dashboard' | 'rw' | 'listening' | 'speaking' | 'study' | 'admin';

export type AuditStatus = 'match' | 'wrong' | 'warning' | 'blank';

export interface QuestionExplanation {
  correctDisplay: string;
  acceptedAnswers: string[];
  evidenceEn: string;
  evidenceVi: string;
  explanationVi: string;
  memoryTipVi: string;
  trapWarningVi?: string;
  photoStatus: AuditStatus;
  photoValue?: string;
  photoNoteVi?: string;
  bookPage: number;
}

export interface NoticeItem {
  letter: string;
  title?: string;
  lines: string[];
}

export interface Part1Question extends QuestionExplanation {
  id: string;
  number: number;
  statement: string;
  correctLetter: string;
}

export interface ChoiceOption {
  letter: string;
  text: string;
  image?: string;
}

export interface MCQQuestion extends QuestionExplanation {
  id: string;
  number: number;
  prompt: string;
  options: ChoiceOption[];
  correctLetter: string;
}

export interface DialogueLine {
  speaker: string;
  text?: string;
  questionNumber?: number;
  exampleLetter?: string;
}

export interface Part3Dialogue {
  instructions: string;
  speakerA: string;
  speakerB: string;
  lines: DialogueLine[];
  options: ChoiceOption[];
  questions: (QuestionExplanation & {
    id: string;
    number: number;
    correctLetter: string;
  })[];
}

export interface Part4Data {
  title: string;
  intro: string;
  paragraphs: string[];
  example: { number: number; statement: string; answer: string };
  questions: (QuestionExplanation & {
    id: string;
    number: number;
    statement: string;
    correctLetter: 'A' | 'B' | 'C';
  })[];
}

export interface Part5Data {
  title: string;
  intro: string;
  /** Segments where `{0}`, `{28}`..`{35}` mark blanks */
  paragraphs: string[];
  example: { number: number; options: ChoiceOption[]; answer: string };
  questions: MCQQuestion[];
}

export interface Part6Question extends QuestionExplanation {
  id: string;
  number: number;
  clue: string;
  firstLetter: string;
  totalLength: number;
}

export interface Part7Data {
  intro: string;
  headerLines?: string[];
  salutation?: string;
  /** Paragraphs with `{0}`, `{41}`..`{50}` markers */
  paragraphs: string[];
  signOff?: string[];
  example: { number: number; answer: string };
  questions: (QuestionExplanation & {
    id: string;
    number: number;
  })[];
}

export interface Part8Data {
  intro: string;
  adTitle: string;
  adSubtitle?: string;
  adLines: string[];
  emailFrom: string;
  emailTo: string;
  emailBody: string;
  notesTitle: string;
  notesSubtitle: string;
  givenField: { label: string; value: string };
  questions: (QuestionExplanation & {
    id: string;
    number: number;
    label: string;
    prefix?: string;
    suffix?: string;
  })[];
}

export interface WritingSample {
  label: string;
  mark: number;
  maxMark: number;
  text: string;
  examinerNoteVi: string;
  isFriendSample?: boolean;
}

export interface Part9Data {
  bookPage: number;
  promptHeader: string;
  bulletPoints: string[];
  wordLimit: [number, number];
  checklistVi: string[];
  modelAnswer: {
    text: string;
    wordCount: number;
    translationVi: string;
    breakdownVi: string[];
  };
  cambridgeSamples: WritingSample[];
  tipsVi: string[];
}

export interface ListeningPart2Data {
  audioSrc: string;
  instructions: string;
  example: { left: string; rightLetter: string; rightLabel: string };
  leftHeader: string;
  rightHeader: string;
  rightOptions: ChoiceOption[];
  transcript: { speaker: string; text: string; highlight?: boolean }[];
  questions: (QuestionExplanation & {
    id: string;
    number: number;
    leftItem: string;
    correctLetter: string;
  })[];
}

export interface ListeningFormPart {
  partNumber: 4 | 5;
  audioSrc: string;
  instructions: string;
  formTitle: string;
  formHeaderLines?: string[];
  givenFields: { label: string; value: string }[];
  transcript: { speaker: string; text: string; highlight?: boolean }[];
  questions: (QuestionExplanation & {
    id: string;
    number: number;
    label: string;
    prefix?: string;
    suffix?: string;
  })[];
}

export interface TestData {
  id: TestId;
  title: string;
  subtitle: string;
  bookPagesRange: string;
  rw: {
    part1: {
      instructions: string;
      example: { statement: string; answer: string };
      notices: NoticeItem[];
      questions: Part1Question[];
    };
    part2: {
      instructions: string;
      topicVi: string;
      example: { prompt: string; options: ChoiceOption[]; answer: string };
      questions: MCQQuestion[];
    };
    part3Short: {
      instructions: string;
      example: { prompt: string; options: ChoiceOption[]; answer: string };
      questions: MCQQuestion[];
    };
    part3Dialogue: Part3Dialogue;
    part4: Part4Data;
    part5: Part5Data;
    part6: {
      instructions: string;
      topicVi: string;
      example: { clue: string; firstLetter: string; answer: string };
      questions: Part6Question[];
    };
    part7: Part7Data;
    part8: Part8Data;
    part9: Part9Data;
  };
  listening: {
    part1: {
      audioSrc: string;
      instructions: string;
      example: { prompt: string; answer: string };
      transcript: { qNum: number; title: string; lines: { speaker: string; text: string; highlight?: boolean }[] }[];
      questions: MCQQuestion[];
    };
    part2: ListeningPart2Data;
    part3: {
      audioSrc: string;
      instructions: string;
      example: { prompt: string; answer: string };
      transcript: { speaker: string; text: string; highlight?: boolean }[];
      questions: MCQQuestion[];
    };
    part4: ListeningFormPart;
    part5: ListeningFormPart;
  };
}

export interface PaperAnnotationItem {
  id: string;
  questionId?: string;
  qLabel: string;
  type: 'circle' | 'write' | 'tick' | 'highlight' | 'note_block';
  /** Percentage coordinates 0..100 relative to the rendered PDF page */
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
  shortNoteVi?: string;
  highlightColor?: 'yellow' | 'mint' | 'pink';
  inkColor?: 'red' | 'blue' | 'emerald' | 'purple';
  photoDiscrepancy?: AuditStatus;
  photoWas?: string;
}

export interface AnnotatedPageData {
  bookPage: number;
  testId: TestId;
  paper: PaperId;
  partLabel: string;
  titleVi: string;
  imageSrc: string;
  audioSrc?: string;
  annotations: PaperAnnotationItem[];
}

export interface FlashcardItem {
  id: string;
  testId: TestId | 'both';
  category: 'paraphrase' | 'collocation' | 'grammar' | 'spelling' | 'trap' | 'listening';
  frontEn: string;
  contextEn: string;
  backVi: string;
  trickVi: string;
}
