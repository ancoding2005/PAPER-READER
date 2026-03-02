// types.ts

export interface WordToken {
  id: string;
  text: string;
  cleanText: string;
  start: number;
  end: number;
  isMath?: boolean; // Đánh dấu nếu là công thức LaTeX
  isWhitespace?: boolean; // Đánh dấu nếu là khoảng trắng
  isPunctuation?: boolean; // Đánh dấu nếu là dấu câu
}

export interface SentenceUnit {
  id: string;
  enText: string;
  vnText: string;
  tokens: WordToken[]; // Token của câu tiếng Anh
  vnTokens: WordToken[]; // Token của câu tiếng Việt
}

export type BlockType = "TEXT" | "FIGURE" | "HEADING";

export interface TextBlock {
  id: string;
  type: "TEXT";
  sentences: SentenceUnit[];
}

export interface FigureBlock {
  id: string;
  type: "FIGURE";
  src: string;
  alt: string;
  enCaption: SentenceUnit;
  vnCaption: string;
}

export interface HeadingBlock {
  id: string;
  type: "HEADING";
  level: number; // 1, 2, 3 for #, ##, ###
  enText: string;
  vnText: string;
}

export type ContentBlock = TextBlock | FigureBlock | HeadingBlock;

export interface DictEntry {
  word: string;
  type: string;
  phonetics?: {
    uk: string;
    us: string;
  };
  // Add optional pronunciationUK to support online dictionary results
  pronunciationUK?: string;
  meanings: string[];
  examples?: string[];
}

export interface DictionaryMap {
  [key: string]: DictEntry;
}

export interface PopupState {
  visible: boolean;
  x: number;
  y: number;
  word?: string;
  entry?: DictEntry;
}
