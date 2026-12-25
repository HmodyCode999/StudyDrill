/**
 * Unified, platform-agnostic AST for StudyDrill Study Guides.
 * Adapters for ChatGPT, Google Gemini, Claude, and standard GFM Markdown
 * all normalize into these semantic primitives.
 */

export interface StudyGuideEntry {
  id: string;
  title: string;
  content: string;
  stripImages: boolean;
  updatedAt: string;
}

export interface PracticeQuestionBlock {
  number: number;
  prompt: string;
  options: Array<{ label: string; text: string }>;
}

export type StudyGuideBadgeTone = 'accent' | 'info' | 'warning' | 'danger' | 'success';
export type StudyGuideCalloutTone = 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'neutral';
export type StudyGuideTableAlign = 'left' | 'center' | 'right' | null;

export interface StudyGuideListItem {
  text: string;
  checked?: boolean;
  description?: string[];
  children?: StudyGuideListBlock[];
}

export interface StudyGuideListBlock {
  type: 'list';
  ordered: boolean;
  taskList?: boolean;
  timeline?: boolean;
  items: StudyGuideListItem[];
}

export interface StudyGuideFootnote {
  id: string;
  text: string;
}

export interface StudyGuideMetricItem {
  label: string;
  value: string;
  hint?: string;
}

export type StudyGuideBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'badge'; text: string; tone: StudyGuideBadgeTone }
  | { type: 'citations'; files: string[] }
  | { type: 'paragraph'; text: string }
  | { type: 'blockquote'; lines: string[]; children?: StudyGuideBlock[] }
  | {
      type: 'callout';
      title: string;
      titleKey?: 'calloutNote' | 'calloutTip' | 'calloutImportant' | 'calloutWarning' | 'calloutCaution';
      lines: string[];
      tone: StudyGuideCalloutTone;
    }
  | {
      type: 'qa';
      question: string;
      ordered: boolean;
      items: string[];
      paragraphs: string[];
      options?: Array<{ label: string; text: string }>;
      answerNote?: string;
    }
  | StudyGuideListBlock
  | {
      type: 'table';
      headers: string[];
      alignments?: StudyGuideTableAlign[];
      rows: string[][];
    }
  | { type: 'code'; language: string; code: string }
  | { type: 'math'; latex: string }
  | { type: 'details'; summary: string; children: StudyGuideBlock[] }
  | { type: 'metrics'; items: StudyGuideMetricItem[] }
  | { type: 'practice'; title: string; questions: PracticeQuestionBlock[] }
  | { type: 'footnotes'; items: StudyGuideFootnote[] }
  | { type: 'divider' };
