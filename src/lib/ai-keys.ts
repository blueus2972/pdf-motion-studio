"use client";

export type AiProvider = "gemini" | "upstage";

export interface AiKeySettings {
  activeProvider: AiProvider;
  geminiKey: string;
  geminiModel: string;
  upstageKey: string;
  upstageModel: string;
}

const STORAGE_KEY = "pdf_motion_studio_ai_keys_v1";

export const DEFAULT_AI_KEY_SETTINGS: AiKeySettings = {
  activeProvider: "gemini",
  geminiKey: "",
  geminiModel: "gemini-2.5-flash",
  upstageKey: "",
  upstageModel: "solar-pro-4",
};

export const GEMINI_MODELS = [
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (빠름 · 무료 티어 추천)" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro (고정밀)" },
];

export const UPSTAGE_MODELS = [
  { id: "solar-pro-4", label: "Solar Pro 4 (업스테이지 최신 고성능)" },
  { id: "solar-mini-4-5", label: "Solar Mini 4.5 (빠름 · 경량)" },
];

export function loadAiKeySettings(): AiKeySettings {
  if (typeof window === "undefined") return { ...DEFAULT_AI_KEY_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_KEY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AiKeySettings>;
    return {
      ...DEFAULT_AI_KEY_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_AI_KEY_SETTINGS };
  }
}

export function saveAiKeySettings(settings: AiKeySettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function clearAiKeySettings(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}
