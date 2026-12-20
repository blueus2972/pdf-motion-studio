export type AspectRatio = "16:9" | "9:16";

export type AssetCategory =
  | "source"
  | "image"
  | "voice"
  | "bgm"
  | "video"
  | "html"
  | "webapp";

export interface PdfPageData {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface ChapterItem {
  id: string;
  group?: string;
  title: string;
  audience?: string;
  startPage: number;
  endPage: number;
  summary: string;
  keyPoints: string[];
  rawText: string;
  selected: boolean;
  source: "auto-outline" | "auto-heading" | "auto-chunk" | "ai-import" | "manual";
}

export interface StyleConfig {
  audience: string;
  protagonist: string;
  visualStyle: string;
  illustrationStyle: string;
  paletteId: string;
  customPalette: string;
  fontComboId: string;
  customFont: string;
  textEntrance: string;
  emphasis: string;
  composition: string;
  transition: string;
  aspectRatio: AspectRatio;
  mood: string;
  borrowedRule: string;
  schoolName: string;
  schoolYear: string;
  semester: string;
  targetDurationSec: number;
}

export interface AssetFile {
  id: string;
  category: AssetCategory;
  filename: string;
  storedName: string;
  relativePath: string;
  mimeType: string;
  size: number;
  durationSec?: number;
  chapterId?: string;
  sceneId?: string;
  createdAt: string;
}

export interface StoryboardScene {
  id: string;
  order: number;
  title: string;
  headline: string;
  narration: string;
  highlightWords: string[];
  imagePrompt: string;
  imageAssetId?: string;
  durationSec: number;
  transition: string;
  layout: "hero-bottom" | "split-left" | "split-right" | "quote-center" | "bullet-card";
}

export type MotionTemplateId = "editorial" | "notebook" | "board";

export interface EpisodeData {
  chapterId: string;
  title: string;
  oneLineMessage: string;
  whyVideo: string;
  scriptRaw: string;
  scenes: StoryboardScene[];
  voiceAssetId?: string;
  bgmAssetId?: string;
  bgmVolume: number; // 0 to 1, default 0.16
  motionTemplate?: MotionTemplateId;
  htmlMode: "auto" | "custom";
  customHtml: string;
  builtHtmlFile?: string;
  mp4File?: string;
  mp4UpdatedAt?: string;
}

export interface QuizItem {
  id: string;
  question: string;
  choices: string[];
  answerIndex: number;
  explanation: string;
}

export interface WebAppConfig {
  cinemaTitle: string;
  subtitle: string;
  usageContext: string;
  endingAction: string;
  endingHeading: string;
  endingPrompt: string;
  practiceChoices: string[];
  quizItems: QuizItem[];
  showMp4Player: boolean;
  showHtmlPlayer: boolean;
  showSummary: boolean;
  showTranscript: boolean;
  attribution: string;
  aiDisclosure: string;
}

export interface VerificationRecord {
  checks: Record<string, boolean>;
  correctedNote: string;
  remainingNote: string;
  aiUsageNote: string;
}

export interface DeploymentRecord {
  id: string;
  provider: "vercel-api" | "zip-export";
  projectName: string;
  url?: string;
  createdAt: string;
  status: "ready" | "error";
  note?: string;
}

export interface StudioProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  sourcePdf?: {
    filename: string;
    storedName: string;
    pageCount: number;
    size: number;
  };
  pages: PdfPageData[];
  chapters: ChapterItem[];
  activeChapterId?: string;
  style: StyleConfig;
  assets: AssetFile[];
  episodes: Record<string, EpisodeData>;
  webapp: WebAppConfig;
  verification: VerificationRecord;
  deployments: DeploymentRecord[];
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  sourcePdfName?: string;
  pageCount: number;
  chapterCount: number;
  selectedChapterCount: number;
  assetCount: number;
  lastDeployUrl?: string;
}
