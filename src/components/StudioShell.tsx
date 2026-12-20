"use client";

import { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  BookOpen,
  Palette,
  Sparkles,
  Film,
  ShieldCheck,
  Rocket,
  ExternalLink,
  Check,
  Loader2,
  FolderOpen,
} from "lucide-react";
import type {
  EpisodeData,
  StudioProject,
  StyleConfig,
  VerificationRecord,
  WebAppConfig,
} from "@/types/studio";
import { StepPdfChapters } from "@/components/StepPdfChapters";
import { StepStyleConfig } from "@/components/StepStyleConfig";
import { StepPromptAssetHub } from "@/components/StepPromptAssetHub";
import { StepVideoStudio } from "@/components/StepVideoStudio";
import { StepVerifyQa } from "@/components/StepVerifyQa";
import { StepWebAppDeploy } from "@/components/StepWebAppDeploy";

interface StudioShellProps {
  project: StudioProject;
  onProjectChange: (next: StudioProject) => void;
  onBackHome: () => void;
}

const STEPS = [
  { id: 1, label: "1. PDF · 챕터", icon: BookOpen },
  { id: 2, label: "2. 스타일 기획", icon: Palette },
  { id: 3, label: "3. 프롬프트 · 재료", icon: Sparkles },
  { id: 4, label: "4. HTML · MP4", icon: Film },
  { id: 5, label: "5. 검증 QA", icon: ShieldCheck },
  { id: 6, label: "6. 웹앱 · 배포", icon: Rocket },
];

export function StudioShell({
  project,
  onProjectChange,
  onBackHome,
}: StudioShellProps) {
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [runtimeMode, setRuntimeMode] = useState<"local" | "vercel">("local");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fetch("/api/runtime")
      .then((r) => r.json())
      .then((d) => {
        if (d.mode === "vercel") setRuntimeMode("vercel");
      })
      .catch(() => {});
  }, []);

  const selectedChapters = project.chapters.filter((c) => c.selected);
  const availableChapters =
    selectedChapters.length > 0 ? selectedChapters : project.chapters;
  const activeChapter =
    availableChapters.find((c) => c.id === project.activeChapterId) ||
    availableChapters[0];

  const activeEpisode: EpisodeData | undefined = activeChapter
    ? project.episodes[activeChapter.id] || {
        chapterId: activeChapter.id,
        title: activeChapter.title,
        oneLineMessage: activeChapter.summary,
        whyVideo: "핵심 내용을 짧고 또렷하게 전달하기 위함",
        scriptRaw: "",
        scenes: [],
        bgmVolume: 0.16,
        htmlMode: "auto",
        customHtml: "",
      }
    : undefined;

  async function savePatchNow(patch: Partial<StudioProject>) {
    setSaving(true);
    try {
      let res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.status === 404) {
        // Re-hydrate full project on recycled Vercel serverless instance
        res = await fetch(`/api/projects/${project.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...project, ...patch }),
        });
      }
      if (res.ok) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 1400);
      }
    } finally {
      setSaving(false);
    }
  }

  function scheduleSave(patch: Partial<StudioProject>) {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void savePatchNow(patch);
    }, 350);
  }

  function handleNameChange(name: string) {
    onProjectChange({ ...project, name });
    scheduleSave({ name });
  }

  function handleUpdateStyle(style: StyleConfig) {
    onProjectChange({ ...project, style });
    scheduleSave({ style });
  }

  function handleUpdateEpisode(nextEpisode: EpisodeData) {
    const episodes = {
      ...project.episodes,
      [nextEpisode.chapterId]: nextEpisode,
    };
    onProjectChange({ ...project, episodes });
    scheduleSave({ episodes });
  }

  function handleUpdateVerification(verification: VerificationRecord) {
    onProjectChange({ ...project, verification });
    scheduleSave({ verification });
  }

  function handleUpdateWebApp(webapp: WebAppConfig) {
    onProjectChange({ ...project, webapp });
    scheduleSave({ webapp });
  }

  function handleSelectActiveChapter(chapterId: string) {
    onProjectChange({ ...project, activeChapterId: chapterId });
    scheduleSave({ activeChapterId: chapterId });
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Sticky Studio Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> 프로젝트 목록
            </button>
            <input
              type="text"
              value={project.name}
              onChange={(e) => handleNameChange(e.target.value)}
              className="min-w-[160px] max-w-[320px] truncate rounded-lg border border-transparent px-2 py-1 text-sm font-extrabold text-slate-900 hover:border-slate-200 focus:border-indigo-400 focus:outline-none"
            />
            <span
              className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                runtimeMode === "vercel"
                  ? "bg-indigo-50 text-indigo-700"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              <FolderOpen className="h-3 w-3" />{" "}
              {runtimeMode === "vercel"
                ? "웹 모드 (MP4는 PC 로컬 지원)"
                : "로컬 스튜디오"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-400">
              {saving ? (
                <span className="inline-flex items-center gap-1 text-indigo-600">
                  <Loader2 className="h-3 w-3 animate-spin" /> 저장 중
                </span>
              ) : savedNotice ? (
                <span className="inline-flex items-center gap-1 text-emerald-600">
                  <Check className="h-3 w-3" /> 자동 저장됨
                </span>
              ) : (
                "자동 저장 활성"
              )}
            </span>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowToolsMenu((v) => !v)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                외부 AI 도구 열기 ▾
              </button>
              {showToolsMenu && (
                <div
                  onMouseLeave={() => setShowToolsMenu(false)}
                  className="absolute right-0 mt-2 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl z-40"
                >
                  {[
                    { label: "Claude", href: "https://claude.ai/" },
                    { label: "Gemini", href: "https://gemini.google.com/" },
                    {
                      label: "Google AI Studio (음성)",
                      href: "https://aistudio.google.com/",
                    },
                    {
                      label: "Google Flow Music",
                      href: "https://labs.google/fx/tools/music-fx",
                    },
                    { label: "Suno (음악)", href: "https://suno.com/" },
                    { label: "Vercel 대시보드", href: "https://vercel.com/new" },
                  ].map((tool) => (
                    <a
                      key={tool.label}
                      href={tool.href}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {tool.label}
                      <ExternalLink className="h-3 w-3 text-slate-400" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 6-Step Progress Bar */}
        <div className="border-t border-slate-100 bg-slate-50/80">
          <div className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    active
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:bg-white hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Active Chapter Selector Bar (visible on Steps 3-5 when chapters exist) */}
      {step >= 3 && step <= 5 && availableChapters.length > 0 && (
        <div className="border-b border-indigo-100 bg-indigo-50/50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2.5 sm:px-6">
            <span className="text-xs font-bold text-indigo-900">
              작업 중인 챕터:
            </span>
            {availableChapters.map((ch, idx) => {
              const isCurrent = ch.id === activeChapter?.id;
              const ep = project.episodes[ch.id];
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectActiveChapter(ch.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    isCurrent
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-white text-slate-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                  }`}
                >
                  <span>
                    {idx + 1}. {ch.title}
                  </span>
                  {ep?.mp4File && (
                    <span className="rounded bg-emerald-500/20 px-1 text-[10px]">
                      MP4
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Workspace Area */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {step === 1 && (
          <StepPdfChapters
            project={project}
            onProjectChange={onProjectChange}
            onSavePatch={savePatchNow}
            onNext={() => setStep(2)}
          />
        )}

        {step === 2 && (
          <StepStyleConfig
            project={project}
            onUpdateStyle={handleUpdateStyle}
            onNext={() => setStep(3)}
          />
        )}

        {step >= 3 && step <= 5 && (!activeChapter || !activeEpisode) && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
            <p className="text-sm font-bold text-slate-800">
              먼저 1단계에서 PDF를 올리고 영상으로 만들 챕터를 선택해 주세요.
            </p>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              1단계로 이동
            </button>
          </div>
        )}

        {step === 3 && activeChapter && activeEpisode && (
          <StepPromptAssetHub
            project={project}
            chapter={activeChapter}
            episode={activeEpisode}
            onUpdateEpisode={handleUpdateEpisode}
            onProjectChange={onProjectChange}
            onNext={() => setStep(4)}
          />
        )}

        {step === 4 && activeChapter && activeEpisode && (
          <StepVideoStudio
            project={project}
            chapter={activeChapter}
            episode={activeEpisode}
            onUpdateEpisode={handleUpdateEpisode}
            onProjectChange={onProjectChange}
            onNext={() => setStep(5)}
          />
        )}

        {step === 5 && activeChapter && activeEpisode && (
          <StepVerifyQa
            project={project}
            chapter={activeChapter}
            episode={activeEpisode}
            onUpdateVerification={handleUpdateVerification}
            onNext={() => setStep(6)}
          />
        )}

        {step === 6 && (
          <StepWebAppDeploy
            project={project}
            onUpdateWebApp={handleUpdateWebApp}
            onProjectChange={onProjectChange}
          />
        )}
      </main>
    </div>
  );
}
