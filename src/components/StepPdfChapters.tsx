"use client";

import { useState, useRef } from "react";
import {
  FileText,
  Upload,
  CheckSquare,
  Square,
  Plus,
  Trash2,
  Sparkles,
  BookOpen,
  AlertCircle,
  Loader2,
} from "lucide-react";
import type { ChapterItem, StudioProject } from "@/types/studio";
import { buildChapterStructurePrompt } from "@/lib/prompts";
import { parsePdfInBrowser } from "@/lib/pdf-client-parser";
import { extractJsonFromText } from "@/lib/json-utils";
import { joinPagesText } from "@/lib/chapter-builder";
import { idbSaveProject } from "@/lib/browser-store";
import { CopyPromptCard } from "@/components/CopyPromptCard";

interface StepPdfChaptersProps {
  runtimeMode: "local" | "vercel";
  project: StudioProject;
  onProjectChange: (next: StudioProject) => void;
  onSavePatch: (
    patch: Partial<StudioProject>,
    fullOverride?: StudioProject
  ) => Promise<void>;
  onNext: () => void;
}

export function StepPdfChapters({
  runtimeMode,
  project,
  onProjectChange,
  onSavePatch,
  onNext,
}: StepPdfChaptersProps) {
  const isWebMode = runtimeMode === "vercel";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAiImport, setShowAiImport] = useState(false);
  const [aiJsonText, setAiJsonText] = useState("");
  const [importingAi, setImportingAi] = useState(false);
  const [expandedChapterId, setExpandedChapterId] = useState<string | null>(
    project.chapters[0]?.id || null
  );

  async function handlePdfUpload(file: File) {
    setError(null);
    setUploading(true);
    try {
      // Parse PDF directly in the browser first (instant, private, and supports large PDFs on Vercel)
      try {
        const parsed = await parsePdfInBrowser(file);
        if (isWebMode) {
          const nextEpisodes = { ...project.episodes };
          for (const ch of parsed.chapters) {
            if (!nextEpisodes[ch.id]) {
              nextEpisodes[ch.id] = {
                chapterId: ch.id,
                title: ch.title,
                oneLineMessage:
                  ch.summary || `${ch.title}의 핵심 내용을 1분 안에 이해한다`,
                whyVideo:
                  "글보다 핵심 키워드와 그림·목소리로 들으면 훨씬 빠르게 기억에 남는다",
                scriptRaw: "",
                scenes: [],
                bgmVolume: 0.16,
                htmlMode: "auto",
                customHtml: "",
              };
            }
          }
          const baseTitle = file.name.replace(/\.pdf$/i, "");
          const saved = await idbSaveProject({
            ...project,
            name:
              project.name === "새 PDF 모션 프로젝트" && baseTitle
                ? baseTitle
                : project.name,
            sourcePdf: {
              filename: file.name,
              storedName: file.name,
              pageCount: parsed.pageCount,
              size: file.size,
            },
            pages: parsed.pages,
            chapters: parsed.chapters,
            activeChapterId: parsed.chapters[0]?.id,
            episodes: nextEpisodes,
            webapp: {
              ...project.webapp,
              cinemaTitle:
                project.webapp.cinemaTitle === "우리 자료 모션 상영관" &&
                baseTitle
                  ? `${baseTitle} 상영관`
                  : project.webapp.cinemaTitle,
              attribution: `${file.name} 기반 제작`,
            },
          });
          onProjectChange(saved);
          setExpandedChapterId(saved.chapters[0]?.id || null);
          return;
        }

        const res = await fetch(`/api/projects/${project.id}/pdf`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            project,
            filename: file.name,
            size: file.size,
            pageCount: parsed.pageCount,
            pages: parsed.pages,
            chapters: parsed.chapters,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "PDF 저장 실패");
        onProjectChange(data.project);
        setExpandedChapterId(data.project.chapters[0]?.id || null);
        return;
      } catch (clientErr) {
        if (isWebMode) throw clientErr;
        console.warn("Browser PDF parse fallback:", clientErr);
      }

      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/projects/${project.id}/pdf`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "PDF 업로드 실패");
      onProjectChange(data.project);
      setExpandedChapterId(data.project.chapters[0]?.id || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF 처리 오류");
    } finally {
      setUploading(false);
    }
  }

  async function handleImportAiChapters() {
    if (!aiJsonText.trim()) return;
    setError(null);
    setImportingAi(true);
    try {
      if (isWebMode) {
        const parsed = extractJsonFromText(aiJsonText) as
          | { chapters?: Array<Record<string, unknown>> }
          | Array<Record<string, unknown>>;
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.chapters)
          ? parsed.chapters
          : [];
        if (list.length === 0) {
          throw new Error("chapters 배열이 비어 있습니다.");
        }
        const maxPage = Math.max(1, project.pages.length);
        const chapters: ChapterItem[] = list.map((item, idx) => {
          const startPage = Math.min(
            maxPage,
            Math.max(1, Number(item.startPage ?? item.start_page ?? 1) || 1)
          );
          const endPage = Math.min(
            maxPage,
            Math.max(
              startPage,
              Number(item.endPage ?? item.end_page ?? startPage) || startPage
            )
          );
          const rawText =
            typeof item.rawText === "string" && item.rawText.trim()
              ? item.rawText.trim()
              : joinPagesText(project.pages, startPage, endPage);
          const keyPoints = Array.isArray(item.keyPoints ?? item.key_points)
            ? ((item.keyPoints ?? item.key_points) as unknown[])
                .map((k) => String(k).trim())
                .filter(Boolean)
            : [];
          return {
            id: `ch_ai_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
            title: String(item.title || `챕터 ${idx + 1}`).trim(),
            startPage,
            endPage,
            summary: String(item.summary || "").trim(),
            keyPoints,
            rawText,
            selected: Boolean(item.selected ?? idx === 0),
            source: "ai-import",
          };
        });
        const nextEpisodes = { ...project.episodes };
        for (const ch of chapters) {
          if (!nextEpisodes[ch.id]) {
            nextEpisodes[ch.id] = {
              chapterId: ch.id,
              title: ch.title,
              oneLineMessage: ch.summary,
              whyVideo: "핵심 내용을 짧고 또렷한 모션 그래픽으로 전달하기 위함",
              scriptRaw: "",
              scenes: [],
              bgmVolume: 0.16,
              htmlMode: "auto",
              customHtml: "",
            };
          }
        }
        const saved = await idbSaveProject({
          ...project,
          chapters,
          activeChapterId:
            chapters.find((c) => c.selected)?.id || chapters[0]?.id,
          episodes: nextEpisodes,
        });
        onProjectChange(saved);
        setAiJsonText("");
        setShowAiImport(false);
        return;
      }

      const res = await fetch(`/api/projects/${project.id}/chapters/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawJson: aiJsonText, project }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "JSON 가져오기 실패");
      onProjectChange(data.project);
      setAiJsonText("");
      setShowAiImport(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "JSON 가져오기 오류");
    } finally {
      setImportingAi(false);
    }
  }

  async function updateChapters(nextChapters: ChapterItem[]) {
    const activeChapterId =
      nextChapters.find((c) => c.id === project.activeChapterId && c.selected)
        ?.id ||
      nextChapters.find((c) => c.selected)?.id ||
      nextChapters[0]?.id;

    const nextEpisodes = { ...project.episodes };
    for (const ch of nextChapters) {
      if (!nextEpisodes[ch.id]) {
        nextEpisodes[ch.id] = {
          chapterId: ch.id,
          title: ch.title,
          oneLineMessage: ch.summary,
          whyVideo: "핵심 내용을 짧고 또렷한 모션 그래픽으로 전달하기 위함",
          scriptRaw: "",
          scenes: [],
          bgmVolume: 0.16,
          htmlMode: "auto",
          customHtml: "",
        };
      }
    }

    const nextFull = {
      ...project,
      chapters: nextChapters,
      activeChapterId,
      episodes: nextEpisodes,
    };
    onProjectChange(nextFull);
    await onSavePatch(
      {
        chapters: nextChapters,
        activeChapterId,
        episodes: nextEpisodes,
      },
      nextFull
    );
  }

  function handleToggleSelect(id: string) {
    const next = project.chapters.map((c) =>
      c.id === id ? { ...c, selected: !c.selected } : c
    );
    void updateChapters(next);
  }

  function handleUpdateField(
    id: string,
    field: keyof ChapterItem,
    value: string | number | string[]
  ) {
    const next = project.chapters.map((c) => {
      if (c.id !== id) return c;
      const updated = { ...c, [field]: value };
      if (
        (field === "startPage" || field === "endPage") &&
        project.pages.length > 0
      ) {
        const sp = Math.max(1, Number(updated.startPage) || 1);
        const ep = Math.max(sp, Number(updated.endPage) || sp);
        updated.startPage = sp;
        updated.endPage = Math.min(project.pages.length, ep);
        updated.rawText = project.pages
          .filter((p) => p.pageNumber >= sp && p.pageNumber <= updated.endPage)
          .map((p) => `[p.${p.pageNumber}]\n${p.text}`)
          .join("\n\n");
      }
      return updated;
    });
    void updateChapters(next);
  }

  function handleAddManualChapter() {
    const maxPage = Math.max(1, project.pages.length);
    const id = `ch_manual_${Date.now().toString(36)}`;
    const newCh: ChapterItem = {
      id,
      title: `새 챕터 ${project.chapters.length + 1}`,
      startPage: 1,
      endPage: Math.min(2, maxPage),
      summary: "영상으로 만들 핵심 내용을 적어 주세요.",
      keyPoints: [],
      rawText:
        project.pages.length > 0
          ? project.pages
              .slice(0, 2)
              .map((p) => `[p.${p.pageNumber}]\n${p.text}`)
              .join("\n\n")
          : "",
      selected: true,
      source: "manual",
    };
    void updateChapters([...project.chapters, newCh]);
    setExpandedChapterId(id);
  }

  function handleDeleteChapter(id: string) {
    void updateChapters(project.chapters.filter((c) => c.id !== id));
  }

  const selectedCount = project.chapters.filter((c) => c.selected).length;

  return (
    <div className="space-y-6">
      {/* PDF Upload Zone */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              1. PDF 자료 업로드 및 챕터 자동 분해
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              PDF를 올리면 목차와 페이지 텍스트를 로컬에서 즉시 추출해 챕터별로
              나눕니다. 그중 영상으로 만들 챕터만 골라 작업할 수 있습니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddManualChapter}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> 직접 챕터 추가
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (file && file.name.toLowerCase().endsWith(".pdf")) {
              void handlePdfUpload(file);
            } else {
              setError("PDF 파일(.pdf)만 업로드할 수 있습니다.");
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handlePdfUpload(f);
            }}
          />
          {uploading ? (
            <div className="flex flex-col items-center gap-2 text-indigo-700">
              <Loader2 className="h-8 w-8 animate-spin" />
              <p className="text-sm font-semibold">
                PDF 페이지를 분석하고 챕터를 구성하는 중...
              </p>
            </div>
          ) : project.sourcePdf ? (
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                <FileText className="h-6 w-6" />
              </div>
              <p className="text-sm font-bold text-slate-900">
                {project.sourcePdf.filename}
              </p>
              <p className="text-xs text-slate-500">
                총 {project.sourcePdf.pageCount}쪽 ·{" "}
                {(project.sourcePdf.size / 1024 / 1024).toFixed(2)} MB · 새 PDF를
                올려 교체하려면 클릭하거나 드래그하세요
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-xs text-indigo-600">
                <Upload className="h-6 w-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                PDF 파일을 이곳에 끌어다 놓거나 클릭해서 선택하세요
              </p>
              <p className="text-xs text-slate-500">
                모든 분석은 내 PC에서 실행되며 외부로 전송되지 않습니다 (HWP는
                PDF로 저장 후 업로드)
              </p>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}
      </div>

      {/* Optional AI Chapter Refinement Round-Trip */}
      {project.pages.length > 0 && (
        <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  더 깔끔한 챕터 정리가 필요하신가요? (Claude · Gemini 왕복 가져오기)
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  목차가 없거나 복잡한 PDF는 아래 프롬프트를 복사해 Claude/Gemini에
                  붙여넣고, 받은 JSON을 그대로 붙여넣으면 챕터 카드가 자동 재구성됩니다.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAiImport((v) => !v)}
              className="rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 shadow-xs ring-1 ring-indigo-200 hover:bg-indigo-50 cursor-pointer"
            >
              {showAiImport ? "접기" : "프롬프트 복사 & JSON 가져오기"}
            </button>
          </div>

          {showAiImport && (
            <div className="mt-4 space-y-4">
              <CopyPromptCard
                title="PDF 챕터 구조화 프롬프트"
                badge="1단계 선택"
                subtitle="복사해서 Claude나 Gemini에 붙여넣고 JSON 응답을 받아 오세요."
                prompt={buildChapterStructurePrompt(project)}
              />
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <label className="block text-xs font-bold text-slate-800">
                  Claude / Gemini가 반환한 챕터 JSON 붙여넣기
                </label>
                <textarea
                  value={aiJsonText}
                  onChange={(e) => setAiJsonText(e.target.value)}
                  rows={6}
                  placeholder='{"chapters": [{"title": "...", "startPage": 1, "endPage": 3, "summary": "...", "keyPoints": ["..."]}]}'
                  className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    disabled={importingAi || !aiJsonText.trim()}
                    onClick={handleImportAiChapters}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    {importingAi ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    챕터 목록으로 적용하기
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Chapter Cards */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-slate-600" />
            <h3 className="text-sm font-bold text-slate-900">
              정리된 챕터 목록 ({project.chapters.length}개 · 영상 제작 선택{" "}
              <span className="text-indigo-600">{selectedCount}개</span>)
            </h3>
          </div>
          {project.chapters.length > 0 && (
            <button
              type="button"
              onClick={onNext}
              disabled={selectedCount === 0}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              선택한 {selectedCount}개 챕터로 기획 시작 →
            </button>
          )}
        </div>

        {project.chapters.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-10 text-center text-sm text-slate-500">
            아직 등록된 챕터가 없습니다. 위에서 PDF 파일을 올리거나 &lsquo;직접 챕터
            추가&rsquo;를 눌러 시작하세요.
          </div>
        ) : (
          <div className="grid gap-3">
            {project.chapters.map((chapter, idx) => {
              const isExpanded = expandedChapterId === chapter.id;
              return (
                <div
                  key={chapter.id}
                  className={`rounded-2xl border transition ${
                    chapter.selected
                      ? "border-indigo-400 bg-white shadow-xs ring-2 ring-indigo-100"
                      : "border-slate-200 bg-white/80"
                  }`}
                >
                  <div className="flex items-start gap-3 p-4">
                    <button
                      type="button"
                      onClick={() => handleToggleSelect(chapter.id)}
                      className="mt-0.5 text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      title="영상 제작 대상 선택/해제"
                    >
                      {chapter.selected ? (
                        <CheckSquare className="h-5 w-5" />
                      ) : (
                        <Square className="h-5 w-5 text-slate-400" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                          CH {idx + 1}
                        </span>
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {chapter.startPage}~{chapter.endPage}쪽
                        </span>
                        <span className="rounded-md bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500">
                          {chapter.source === "auto-outline"
                            ? "PDF 목차"
                            : chapter.source === "auto-heading"
                            ? "제목 감지"
                            : chapter.source === "ai-import"
                            ? "AI 정리"
                            : chapter.source === "manual"
                            ? "직접 추가"
                            : "페이지 묶음"}
                        </span>
                        <input
                          type="text"
                          value={chapter.title}
                          onChange={(e) =>
                            handleUpdateField(chapter.id, "title", e.target.value)
                          }
                          className="min-w-[200px] flex-1 rounded-lg border border-transparent px-2 py-0.5 text-sm font-bold text-slate-900 hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {chapter.summary}
                      </p>
                      {chapter.keyPoints.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {chapter.keyPoints.map((kp, i) => (
                            <span
                              key={i}
                              className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-700"
                            >
                              · {kp}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedChapterId(isExpanded ? null : chapter.id)
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {isExpanded ? "접기" : "원문·편집"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteChapter(chapter.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="챕터 삭제"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50/60 p-4 space-y-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            시작 쪽
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, project.pages.length)}
                            value={chapter.startPage}
                            onChange={(e) =>
                              handleUpdateField(
                                chapter.id,
                                "startPage",
                                Number(e.target.value)
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            끝 쪽
                          </label>
                          <input
                            type="number"
                            min={chapter.startPage}
                            max={Math.max(1, project.pages.length)}
                            value={chapter.endPage}
                            onChange={(e) =>
                              handleUpdateField(
                                chapter.id,
                                "endPage",
                                Number(e.target.value)
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            한 줄 요약
                          </label>
                          <input
                            type="text"
                            value={chapter.summary}
                            onChange={(e) =>
                              handleUpdateField(
                                chapter.id,
                                "summary",
                                e.target.value
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          추출된 원문 텍스트 (직접 다듬거나 추가 가능 ·{" "}
                          {chapter.rawText.length.toLocaleString()}자)
                        </label>
                        <textarea
                          rows={6}
                          value={chapter.rawText}
                          onChange={(e) =>
                            handleUpdateField(
                              chapter.id,
                              "rawText",
                              e.target.value
                            )
                          }
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 focus:border-indigo-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
