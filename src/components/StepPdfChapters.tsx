"use client";

import { useState, useRef, useMemo } from "react";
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
  Search,
  Merge,
  LayoutGrid,
  List,
  Check,
} from "lucide-react";
import type { ChapterItem, StudioProject } from "@/types/studio";
import {
  buildChapterStructurePdfAttachPrompt,
  buildChapterStructurePrompt,
} from "@/lib/prompts";
import { parsePdfInBrowser } from "@/lib/pdf-client-parser";
import {
  joinPagesText,
  parseImportedChaptersFlexible,
  summarizeText,
} from "@/lib/chapter-builder";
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

function formatPageRange(startPage: number, endPage: number): string {
  return startPage === endPage ? `${startPage}쪽` : `${startPage}~${endPage}쪽`;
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
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [promptMode, setPromptMode] = useState<"attach-pdf" | "with-text">(
    "attach-pdf"
  );
  const [aiJsonText, setAiJsonText] = useState("");
  const [importingAi, setImportingAi] = useState(false);
  const [focusedChapterId, setFocusedChapterId] = useState<string | null>(
    project.activeChapterId || project.chapters[0]?.id || null
  );
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [audienceFilter, setAudienceFilter] = useState<string>("전체");
  const [searchQuery, setSearchQuery] = useState("");

  async function handlePdfUpload(file: File) {
    setError(null);
    setUploading(true);
    try {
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
          setFocusedChapterId(saved.chapters[0]?.id || null);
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
        setFocusedChapterId(data.project.chapters[0]?.id || null);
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
      setFocusedChapterId(data.project.chapters[0]?.id || null);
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
        const chapters = parseImportedChaptersFlexible(
          aiJsonText,
          project.pages
        );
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
        setFocusedChapterId(saved.chapters[0]?.id || null);
        setAiJsonText("");
        setShowAiPanel(false);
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
      setFocusedChapterId(data.project.chapters[0]?.id || null);
      setAiJsonText("");
      setShowAiPanel(false);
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
        updated.rawText = joinPagesText(
          project.pages,
          updated.startPage,
          updated.endPage
        );
      }
      return updated;
    });
    void updateChapters(next);
  }

  function handleMergeWithNext(id: string) {
    const idx = project.chapters.findIndex((c) => c.id === id);
    if (idx < 0 || idx >= project.chapters.length - 1) return;
    const curr = project.chapters[idx];
    const nextCh = project.chapters[idx + 1];

    const startPage = Math.min(curr.startPage, nextCh.startPage);
    const endPage = Math.max(curr.endPage, nextCh.endPage);
    const rawText =
      project.pages.length > 0
        ? joinPagesText(project.pages, startPage, endPage)
        : [curr.rawText, nextCh.rawText].filter(Boolean).join("\n\n");
    const autoSum = summarizeText(rawText);

    const merged: ChapterItem = {
      ...curr,
      startPage,
      endPage,
      rawText,
      summary: curr.summary || autoSum.summary,
      keyPoints:
        curr.keyPoints.length >= 2 ? curr.keyPoints : autoSum.keyPoints,
      selected: curr.selected || nextCh.selected,
    };

    const nextChapters = [
      ...project.chapters.slice(0, idx),
      merged,
      ...project.chapters.slice(idx + 2),
    ];
    void updateChapters(nextChapters);
    setFocusedChapterId(merged.id);
  }

  function handleAddManualChapter() {
    const maxPage = Math.max(1, project.pages.length);
    const id = `ch_manual_${Date.now().toString(36)}`;
    const newCh: ChapterItem = {
      id,
      group: "직접 추가",
      title: `새 주제 ${project.chapters.length + 1}`,
      audience: "모두",
      startPage: 1,
      endPage: Math.min(2, maxPage),
      summary: "영상으로 만들 핵심 내용을 적어 주세요.",
      keyPoints: [],
      rawText:
        project.pages.length > 0
          ? joinPagesText(project.pages, 1, Math.min(2, maxPage))
          : "",
      selected: true,
      source: "manual",
    };
    void updateChapters([...project.chapters, newCh]);
    setFocusedChapterId(id);
  }

  function handleDeleteChapter(id: string) {
    const next = project.chapters.filter((c) => c.id !== id);
    void updateChapters(next);
    if (focusedChapterId === id) {
      setFocusedChapterId(next[0]?.id || null);
    }
  }

  // Indexing & Filtering
  const indexedChapters = useMemo(
    () => project.chapters.map((ch, i) => ({ ch, num: i + 1 })),
    [project.chapters]
  );

  const audienceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ch of project.chapters) {
      if (ch.audience?.trim()) set.add(ch.audience.trim());
    }
    return ["전체", ...Array.from(set)];
  }, [project.chapters]);

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return indexedChapters.filter(({ ch }) => {
      if (audienceFilter !== "전체" && (ch.audience || "모두") !== audienceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        ch.title.toLowerCase().includes(q) ||
        (ch.group || "").toLowerCase().includes(q) ||
        ch.summary.toLowerCase().includes(q) ||
        ch.rawText.toLowerCase().includes(q)
      );
    });
  }, [indexedChapters, audienceFilter, searchQuery]);

  // Group chapters while preserving order
  const groupedSections = useMemo(() => {
    const groups: Array<{
      groupName: string;
      items: Array<{ ch: ChapterItem; num: number }>;
    }> = [];
    const map = new Map<
      string,
      { groupName: string; items: Array<{ ch: ChapterItem; num: number }> }
    >();

    for (const entry of filteredChapters) {
      const gName = entry.ch.group?.trim() || "전체 주제";
      let bucket = map.get(gName);
      if (!bucket) {
        bucket = { groupName: gName, items: [] };
        map.set(gName, bucket);
        groups.push(bucket);
      }
      bucket.items.push(entry);
    }
    return groups;
  }, [filteredChapters]);

  const focusedChapter =
    project.chapters.find((c) => c.id === focusedChapterId) ||
    project.chapters[0] ||
    null;
  const focusedIdx = focusedChapter
    ? project.chapters.findIndex((c) => c.id === focusedChapter.id)
    : -1;

  const selectedCount = project.chapters.filter((c) => c.selected).length;

  return (
    <div className="space-y-6">
      {/* 1. PDF Upload Zone */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              1. PDF 자료 업로드 및 대단원 · 주제 분류
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              PDF를 올린 뒤, AI 분류 프롬프트로 대단원·연속 쪽수를 한 번에
              정리하거나 아래 주제 카드를 직접 선택·병합할 수 있습니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddManualChapter}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> 주제 직접 추가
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
          className={`mt-4 flex cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-5 transition hover:border-indigo-400 hover:bg-indigo-50/30 ${
            project.sourcePdf ? "py-4" : "flex-col py-9 text-center"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handlePdfUpload(f);
              e.target.value = "";
            }}
          />
          {uploading ? (
            <div className="flex items-center gap-2.5 text-indigo-700">
              <Loader2 className="h-5 w-5 animate-spin" />
              <p className="text-sm font-semibold">
                PDF 페이지를 분석하고 텍스트를 정리하는 중...
              </p>
            </div>
          ) : project.sourcePdf ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {project.sourcePdf.filename}
                  </p>
                  <p className="text-xs text-slate-500">
                    총 {project.sourcePdf.pageCount}쪽 ·{" "}
                    {(project.sourcePdf.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
                클릭 또는 드래그해 PDF 교체
              </span>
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
                브라우저에서 직접 분석하므로 대용량 PDF도 제한 없이 처리됩니다
                (HWP는 PDF로 저장 후 업로드)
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

      {/* 2. AI Smart Chapter Grouping Card (Front & Center) */}
      {project.pages.length > 0 && (
        <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  AI로 실제 내용대로 대단원 · 주제 정확히 분류하기 (추천)
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  8~10쪽처럼 여러 쪽에 걸친 같은 내용이 쪼개져 보인다면, 아래
                  프롬프트를 Claude/Gemini에 넣고 받은 JSON을 붙여넣으세요.
                  대단원별 주제 타일이 정확하게 재구성됩니다.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAiPanel((v) => !v)}
              className={`rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition cursor-pointer ${
                showAiPanel
                  ? "bg-white text-slate-700 ring-1 ring-slate-200"
                  : "bg-indigo-600 text-white hover:bg-indigo-700"
              }`}
            >
              {showAiPanel ? "접기" : "AI 챕터 분류 프롬프트 열기"}
            </button>
          </div>

          {showAiPanel && (
            <div className="mt-4 space-y-4">
              {/* Mode switcher: Attach PDF vs Include Text */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPromptMode("attach-pdf")}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    promptMode === "attach-pdf"
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                  }`}
                >
                  방법 ① Claude/Gemini에 PDF 직접 첨부용 (가장 정확 · 추천)
                </button>
                <button
                  type="button"
                  onClick={() => setPromptMode("with-text")}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    promptMode === "with-text"
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                  }`}
                >
                  방법 ② PDF 추출 텍스트 포함 프롬프트 (복붙만 할 때)
                </button>
              </div>

              <CopyPromptCard
                title={
                  promptMode === "attach-pdf"
                    ? "PDF 직접 첨부용 대단원·주제 분류 프롬프트"
                    : "추출 텍스트 기반 대단원·주제 분류 프롬프트"
                }
                badge={promptMode === "attach-pdf" ? "가장 정확" : "텍스트 포함"}
                subtitle={
                  promptMode === "attach-pdf"
                    ? "Claude나 Gemini 채팅창에 원본 PDF 파일을 첨부하고 이 프롬프트를 그대로 붙여넣으세요."
                    : "PDF 첨부 없이 이 프롬프트만 Claude/Gemini에 붙여넣고 JSON을 받아 오세요."
                }
                prompt={
                  promptMode === "attach-pdf"
                    ? buildChapterStructurePdfAttachPrompt(project)
                    : buildChapterStructurePrompt(project)
                }
              />

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <label className="block text-xs font-bold text-slate-800">
                  Claude / Gemini가 만들어 준 대단원·주제 JSON 붙여넣기
                </label>
                <textarea
                  value={aiJsonText}
                  onChange={(e) => setAiJsonText(e.target.value)}
                  rows={6}
                  placeholder='{"chapters": [{"group": "I·II 개요와 방향", "title": "핵심 용어", "audience": "모두", "startPage": 8, "endPage": 10, "summary": "...", "keyPoints": ["..."]}]}'
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50/40 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    적용 시 각 주제의 `startPage~endPage`에 맞는 PDF 원문이
                    자동으로 연결됩니다.
                  </span>
                  <button
                    type="button"
                    disabled={importingAi || !aiJsonText.trim()}
                    onClick={handleImportAiChapters}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    {importingAi ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    대단원 · 주제 타일로 적용하기
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Grouped Topic Tile Grid (Screenshot 6 Style!) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-extrabold text-slate-900">
              주제 목록 ({project.chapters.length}개 · 영상 제작 선택{" "}
              <span className="text-rose-600">{selectedCount}개</span>)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" /> 대단원 타일
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                  viewMode === "list"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                <List className="h-3.5 w-3.5" /> 목록 보기
              </button>
            </div>

            {project.chapters.length > 0 && (
              <button
                type="button"
                onClick={onNext}
                disabled={selectedCount === 0}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                선택한 {selectedCount}개 주제로 기획 시작 →
              </button>
            )}
          </div>
        </div>

        {/* Audience Filter & Search */}
        {project.chapters.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {audienceOptions.map((aud) => (
                <button
                  key={aud}
                  type="button"
                  onClick={() => setAudienceFilter(aud)}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    audienceFilter === aud
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {aud}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="주제명·내용 검색..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        )}

        {project.chapters.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-10 text-center text-sm text-slate-500">
            아직 등록된 주제가 없습니다. 위에서 PDF 파일을 올리거나 &lsquo;주제
            직접 추가&rsquo;를 눌러 시작하세요.
          </div>
        ) : viewMode === "grid" ? (
          /* SCREENSHOT 6 STYLE: Grouped Editorial Topic Tile Grid */
          <div className="space-y-7">
            {groupedSections.map((section) => (
              <div key={section.groupName}>
                <div className="border-t-2 border-slate-900 pt-2.5 pb-3 flex items-baseline justify-between gap-2">
                  <h4 className="text-sm font-extrabold tracking-tight text-slate-900">
                    {section.groupName}
                  </h4>
                  <span className="text-[11px] font-medium text-slate-400">
                    {section.items.length}개 주제
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 border-t border-l border-slate-200">
                  {section.items.map(({ ch, num }) => {
                    const isFocused = focusedChapter?.id === ch.id;
                    return (
                      <div
                        key={ch.id}
                        onClick={() => setFocusedChapterId(ch.id)}
                        className={`group relative flex cursor-pointer items-start gap-3 border-r border-b border-slate-200 p-3.5 transition ${
                          isFocused
                            ? "bg-slate-950 text-white"
                            : ch.selected
                            ? "bg-indigo-50/50 hover:bg-indigo-50"
                            : "bg-white hover:bg-slate-50"
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-6 shrink-0 text-sm font-extrabold tabular-nums ${
                            isFocused ? "text-rose-400" : "text-rose-600"
                          }`}
                        >
                          {num}
                        </span>

                        <div className="min-w-0 flex-1 pr-5">
                          <div
                            className={`text-sm font-bold leading-snug line-clamp-2 ${
                              isFocused ? "text-white" : "text-slate-900"
                            }`}
                          >
                            {ch.title}
                          </div>
                          <div
                            className={`mt-1 text-xs font-medium ${
                              isFocused ? "text-slate-300" : "text-slate-500"
                            }`}
                          >
                            {formatPageRange(ch.startPage, ch.endPage)}
                            {ch.audience ? ` · ${ch.audience}` : ""}
                          </div>
                        </div>

                        {/* Multi-select checkbox */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleSelect(ch.id);
                          }}
                          title={
                            ch.selected
                              ? "영상 제작 대상에서 해제"
                              : "영상 제작 대상으로 선택"
                          }
                          className={`absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-md border transition cursor-pointer ${
                            ch.selected
                              ? "border-indigo-500 bg-indigo-600 text-white"
                              : isFocused
                              ? "border-slate-600 bg-slate-800 text-transparent hover:border-slate-400"
                              : "border-slate-300 bg-white text-transparent hover:border-indigo-400"
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Compact List View */
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {filteredChapters.map(({ ch, num }) => {
              const isFocused = focusedChapter?.id === ch.id;
              return (
                <div
                  key={ch.id}
                  onClick={() => setFocusedChapterId(ch.id)}
                  className={`flex cursor-pointer items-center gap-3 px-4 py-3 text-xs transition ${
                    isFocused ? "bg-slate-900 text-white" : "hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleSelect(ch.id);
                    }}
                    className="cursor-pointer"
                  >
                    {ch.selected ? (
                      <CheckSquare className="h-4 w-4 text-indigo-500" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400" />
                    )}
                  </button>
                  <span className="w-6 font-extrabold text-rose-500">
                    {num}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      isFocused
                        ? "bg-slate-800 text-slate-200"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {ch.group || "전체"}
                  </span>
                  <span className="font-bold flex-1 truncate">{ch.title}</span>
                  <span
                    className={isFocused ? "text-slate-300" : "text-slate-500"}
                  >
                    {formatPageRange(ch.startPage, ch.endPage)} ·{" "}
                    {ch.audience || "모두"}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Focused Topic Detail & Inline Editor / Merge Panel */}
      {focusedChapter && (
        <div className="rounded-2xl border-2 border-slate-900/15 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-extrabold text-white">
                  #{focusedIdx + 1}
                </span>
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                  {focusedChapter.group || "전체 주제"}
                </span>
                <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800">
                  {formatPageRange(
                    focusedChapter.startPage,
                    focusedChapter.endPage
                  )}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  대상: {focusedChapter.audience || "모두"}
                </span>
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                {focusedChapter.title}
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                {focusedChapter.summary}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggleSelect(focusedChapter.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                  focusedChapter.selected
                    ? "bg-indigo-600 text-white hover:bg-indigo-700"
                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {focusedChapter.selected ? (
                  <>
                    <CheckSquare className="h-3.5 w-3.5" /> 영상 제작 선택됨
                  </>
                ) : (
                  <>
                    <Square className="h-3.5 w-3.5" /> 영상 제작 대상에 추가
                  </>
                )}
              </button>

              {focusedIdx >= 0 && focusedIdx < project.chapters.length - 1 && (
                <button
                  type="button"
                  onClick={() => handleMergeWithNext(focusedChapter.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  title="바로 다음 주제와 쪽 범위 및 원문을 하나로 합칩니다"
                >
                  <Merge className="h-3.5 w-3.5" /> 다음 주제(#
                  {focusedIdx + 2})와 합치기
                </button>
              )}

              <button
                type="button"
                onClick={() => handleDeleteChapter(focusedChapter.id)}
                className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                title="이 주제 삭제"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {focusedChapter.keyPoints.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {focusedChapter.keyPoints.map((kp, i) => (
                <span
                  key={i}
                  className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
                >
                  · {kp}
                </span>
              ))}
            </div>
          )}

          {/* Inline metadata editors */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600">
                대단원 (그룹명)
              </label>
              <input
                type="text"
                value={focusedChapter.group || ""}
                onChange={(e) =>
                  handleUpdateField(focusedChapter.id, "group", e.target.value)
                }
                placeholder="예: I·II 개요와 방향"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600">
                주제 제목
              </label>
              <input
                type="text"
                value={focusedChapter.title}
                onChange={(e) =>
                  handleUpdateField(focusedChapter.id, "title", e.target.value)
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600">
                추천 대상
              </label>
              <input
                type="text"
                value={focusedChapter.audience || ""}
                onChange={(e) =>
                  handleUpdateField(
                    focusedChapter.id,
                    "audience",
                    e.target.value
                  )
                }
                placeholder="모두 / 교사 / 학생"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600">
                  시작 쪽
                </label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, project.pages.length)}
                  value={focusedChapter.startPage}
                  onChange={(e) =>
                    handleUpdateField(
                      focusedChapter.id,
                      "startPage",
                      Number(e.target.value)
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600">
                  끝 쪽
                </label>
                <input
                  type="number"
                  min={focusedChapter.startPage}
                  max={Math.max(1, project.pages.length)}
                  value={focusedChapter.endPage}
                  onChange={(e) =>
                    handleUpdateField(
                      focusedChapter.id,
                      "endPage",
                      Number(e.target.value)
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600">
              한 줄 요약
            </label>
            <input
              type="text"
              value={focusedChapter.summary}
              onChange={(e) =>
                handleUpdateField(focusedChapter.id, "summary", e.target.value)
              }
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600">
              연결된 PDF 원문 텍스트 (쪽 번호를 바꾸면 자동 갱신 ·{" "}
              {focusedChapter.rawText.length.toLocaleString()}자)
            </label>
            <textarea
              rows={7}
              value={focusedChapter.rawText}
              onChange={(e) =>
                handleUpdateField(focusedChapter.id, "rawText", e.target.value)
              }
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-700 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}
