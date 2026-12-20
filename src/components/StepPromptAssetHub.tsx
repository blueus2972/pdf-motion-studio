"use client";

import { useState } from "react";
import {
  FileText,
  Image as ImageIcon,
  Mic,
  Music,
  Upload,
  Trash2,
  Plus,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import type {
  AssetCategory,
  ChapterItem,
  EpisodeData,
  StoryboardScene,
  StudioProject,
} from "@/types/studio";
import {
  buildBgmPrompt,
  buildImagePromptsText,
  buildStoryboardPrompt,
  buildVoiceScriptText,
  parseStoryboardImport,
  rebalanceSceneDurations,
} from "@/lib/prompts";
import { CopyPromptCard } from "@/components/CopyPromptCard";
import { idbDeleteAsset, idbSaveAsset } from "@/lib/browser-store";

interface StepPromptAssetHubProps {
  runtimeMode: "local" | "vercel";
  assetUrlMap: Record<string, string>;
  project: StudioProject;
  chapter: ChapterItem;
  episode: EpisodeData;
  onUpdateEpisode: (next: EpisodeData) => void;
  onProjectChange: (next: StudioProject) => void;
  onNext: () => void;
}

export function StepPromptAssetHub({
  runtimeMode,
  assetUrlMap,
  project,
  chapter,
  episode,
  onUpdateEpisode,
  onProjectChange,
  onNext,
}: StepPromptAssetHubProps) {
  const isWebMode = runtimeMode === "vercel";
  const [subTab, setSubTab] = useState<"script" | "images" | "audio">("script");
  const [storyboardPaste, setStoryboardPaste] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  const voiceAsset = project.assets.find((a) => a.id === episode.voiceAssetId);
  const bgmAsset = project.assets.find((a) => a.id === episode.bgmAssetId);
  const imageAssets = project.assets.filter((a) => a.category === "image");

  const totalSceneDuration =
    Math.round(
      episode.scenes.reduce((acc, s) => acc + (s.durationSec || 0), 0) * 10
    ) / 10;

  function handleImportStoryboard() {
    setImportError(null);
    try {
      const targetSec =
        voiceAsset?.durationSec || project.style.targetDurationSec || 60;
      const parsed = parseStoryboardImport(storyboardPaste, targetSec);
      const balanced = voiceAsset?.durationSec
        ? rebalanceSceneDurations(parsed.scenes, voiceAsset.durationSec)
        : parsed.scenes;

      onUpdateEpisode({
        ...episode,
        title: parsed.title || episode.title,
        oneLineMessage: parsed.oneLineMessage || episode.oneLineMessage,
        scriptRaw: parsed.scriptRaw,
        scenes: balanced,
      });
      setStoryboardPaste("");
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "스토리보드 JSON 파싱 실패"
      );
    }
  }

  function handleAddEmptyScene() {
    const idx = episode.scenes.length + 1;
    const newScene: StoryboardScene = {
      id: `sc_${Date.now().toString(36)}`,
      order: idx,
      title: `장면 ${idx}`,
      headline: "화면에 크게 보일 핵심 문장",
      narration: "이 장면에서 목소리로 읽힐 설명 대본을 적어 주세요.",
      highlightWords: ["핵심"],
      imagePrompt: "Clean editorial illustration, no text, no watermark",
      durationSec: 8,
      transition: project.style.transition || "fade-slide",
      layout: "split-right",
    };
    onUpdateEpisode({
      ...episode,
      scenes: [...episode.scenes, newScene],
    });
  }

  function handleUpdateScene(
    sceneId: string,
    patch: Partial<StoryboardScene>
  ) {
    const nextScenes = episode.scenes.map((s) =>
      s.id === sceneId ? { ...s, ...patch } : s
    );
    onUpdateEpisode({ ...episode, scenes: nextScenes });
  }

  function handleDeleteScene(sceneId: string) {
    const nextScenes = episode.scenes
      .filter((s) => s.id !== sceneId)
      .map((s, idx) => ({ ...s, order: idx + 1 }));
    onUpdateEpisode({ ...episode, scenes: nextScenes });
  }

  function handleSyncDurationsToVoice() {
    if (!voiceAsset?.durationSec) return;
    const rebalanced = rebalanceSceneDurations(
      episode.scenes,
      voiceAsset.durationSec
    );
    onUpdateEpisode({ ...episode, scenes: rebalanced });
  }

  async function handleUploadAsset(params: {
    file: File;
    category: AssetCategory;
    sceneId?: string;
  }) {
    const key = `${params.category}:${params.sceneId || "global"}`;
    setUploadingKey(key);
    setImportError(null);
    try {
      if (isWebMode) {
        const result = await idbSaveAsset({
          project,
          file: params.file,
          category: params.category,
          chapterId: chapter.id,
          sceneId: params.sceneId,
        });
        onProjectChange(result.project);
        return;
      }

      const formData = new FormData();
      formData.append("file", params.file);
      formData.append("category", params.category);
      formData.append("chapterId", chapter.id);
      if (params.sceneId) formData.append("sceneId", params.sceneId);

      const res = await fetch(`/api/projects/${project.id}/assets`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "업로드 실패");
      onProjectChange(data.project);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "업로드 오류");
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleDeleteAsset(assetId: string) {
    if (isWebMode) {
      const updated = await idbDeleteAsset(project, assetId);
      onProjectChange(updated);
      return;
    }
    const res = await fetch(
      `/api/projects/${project.id}/assets?assetId=${encodeURIComponent(assetId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      const data = await res.json();
      onProjectChange(data.project);
    }
  }

  const assetUrl = (relativePath: string) =>
    isWebMode
      ? assetUrlMap[relativePath] || ""
      : `/api/projects/${project.id}/files/${relativePath}`;

  return (
    <div className="space-y-6">
      {/* Chapter Episode Summary Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                현재 작업 챕터 · {chapter.startPage}~{chapter.endPage}쪽
              </span>
              {voiceAsset?.durationSec && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <Clock className="h-3 w-3" /> 실측 음성 {voiceAsset.durationSec}초
                </span>
              )}
            </div>
            <input
              type="text"
              value={episode.title}
              onChange={(e) =>
                onUpdateEpisode({ ...episode, title: e.target.value })
              }
              className="mt-1.5 w-full rounded-lg border border-transparent text-lg font-bold text-slate-900 hover:border-slate-200 focus:border-indigo-400 focus:px-2 focus:outline-none"
            />
            <input
              type="text"
              value={episode.oneLineMessage}
              onChange={(e) =>
                onUpdateEpisode({ ...episode, oneLineMessage: e.target.value })
              }
              placeholder="시청자가 기억할 핵심 한 문장"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-700 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onNext}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            4단계 · HTML &amp; MP4 영상 만들기 →
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {[
            {
              id: "script" as const,
              label: `① 대본 & 장면 기획 (${episode.scenes.length}장면)`,
              icon: FileText,
            },
            {
              id: "images" as const,
              label: `② 장면 이미지 수집 (${
                episode.scenes.filter((s) => s.imageAssetId).length
              }/${episode.scenes.length})`,
              icon: ImageIcon,
            },
            {
              id: "audio" as const,
              label: `③ 음성 & 배경음악 (${voiceAsset ? "음성O" : "음성X"} · ${
                bgmAsset ? "BGM O" : "BGM X"
              })`,
              icon: Mic,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {importError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {importError}
        </div>
      )}

      {/* TAB 1: Script & Storyboard */}
      {subTab === "script" && (
        <div className="space-y-5">
          <CopyPromptCard
            title="대본 & 장면별 스토리보드 생성 프롬프트"
            badge="STEP 3-1"
            subtitle="복사해 Claude/Gemini에 붙여넣고, 반환된 JSON을 아래 입력창에 붙여넣으면 장면 카드가 자동 생성됩니다."
            prompt={buildStoryboardPrompt(project, chapter, episode, voiceAsset)}
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <label className="block text-xs font-bold text-slate-800">
              Claude / Gemini 스토리보드 JSON 붙여넣기
            </label>
            <textarea
              rows={5}
              value={storyboardPaste}
              onChange={(e) => setStoryboardPaste(e.target.value)}
              placeholder='{"title": "...", "oneLineMessage": "...", "scenes": [...]}'
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleAddEmptyScene}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> 장면 직접 추가
              </button>
              <button
                type="button"
                disabled={!storyboardPaste.trim()}
                onClick={handleImportStoryboard}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" /> JSON으로 장면 카드 생성
              </button>
            </div>
          </div>

          {/* Scene Cards */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                장면별 스토리보드 ({episode.scenes.length}개 · 합계{" "}
                <span className="text-indigo-600">{totalSceneDuration}초</span>)
              </h3>
              {voiceAsset?.durationSec && episode.scenes.length > 0 && (
                <button
                  type="button"
                  onClick={handleSyncDurationsToVoice}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Clock className="h-3.5 w-3.5" /> 실측 음성(
                  {voiceAsset.durationSec}초)에 맞춰 장면 시간 자동 배분
                </button>
              )}
            </div>

            {episode.scenes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center text-xs text-slate-500">
                아직 장면이 없습니다. 위 프롬프트를 실행해 JSON을 붙여넣거나
                &lsquo;장면 직접 추가&rsquo;를 눌러 시작하세요.
              </div>
            ) : (
              episode.scenes.map((scene, idx) => (
                <div
                  key={scene.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={scene.title}
                        onChange={(e) =>
                          handleUpdateScene(scene.id, { title: e.target.value })
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={scene.layout}
                        onChange={(e) =>
                          handleUpdateScene(scene.id, {
                            layout: e.target.value as StoryboardScene["layout"],
                          })
                        }
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                      >
                        <option value="split-right">좌 글자 / 우 그림</option>
                        <option value="split-left">좌 그림 / 우 글자</option>
                        <option value="hero-bottom">상단 그림 / 하단 자막</option>
                        <option value="quote-center">중앙 임팩트 타이포</option>
                        <option value="bullet-card">핵심 카드형</option>
                      </select>
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                        <input
                          type="number"
                          step="0.5"
                          min={2}
                          value={scene.durationSec}
                          onChange={(e) =>
                            handleUpdateScene(scene.id, {
                              durationSec: Number(e.target.value) || 5,
                            })
                          }
                          className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right text-xs font-bold"
                        />
                        초
                      </label>
                      <button
                        type="button"
                        onClick={() => handleDeleteScene(scene.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        화면에 크게 표시할 핵심 문구 (18자 내외 권장)
                      </label>
                      <input
                        type="text"
                        value={scene.headline}
                        onChange={(e) =>
                          handleUpdateScene(scene.id, {
                            headline: e.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        강조 낱말 (쉼표로 구분)
                      </label>
                      <input
                        type="text"
                        value={scene.highlightWords.join(", ")}
                        onChange={(e) =>
                          handleUpdateScene(scene.id, {
                            highlightWords: e.target.value
                              .split(",")
                              .map((w) => w.trim())
                              .filter(Boolean),
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500">
                      목소리 내레이션 대본
                    </label>
                    <textarea
                      rows={2}
                      value={scene.narration}
                      onChange={(e) =>
                        handleUpdateScene(scene.id, {
                          narration: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-xs leading-relaxed text-slate-700"
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Images */}
      {subTab === "images" && (
        <div className="space-y-5">
          <CopyPromptCard
            title="장면별 일관된 화풍 이미지 프롬프트 묶음"
            badge="STEP 3-2"
            subtitle="Gemini(Imagen / Nano Banana), ChatGPT, Canva 등에 복사해 이미지를 만들고 각 장면에 올려 주세요."
            prompt={buildImagePromptsText(project, episode)}
            tools={[
              { label: "Gemini", href: "https://gemini.google.com/" },
              { label: "Google AI Studio", href: "https://aistudio.google.com/" },
              { label: "Claude", href: "https://claude.ai/" },
            ]}
          />

          <div className="grid gap-4 md:grid-cols-2">
            {episode.scenes.map((scene, idx) => {
              const linkedAsset = project.assets.find(
                (a) => a.id === scene.imageAssetId
              );
              const isUploading = uploadingKey === `image:${scene.id}`;

              return (
                <div
                  key={scene.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      장면 #{idx + 1} · {scene.title}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {scene.durationSec}초
                    </span>
                  </div>

                  <p className="rounded-xl bg-slate-50 p-2.5 font-mono text-[11px] text-slate-600">
                    {scene.imagePrompt || "(이미지 프롬프트 없음)"}
                  </p>

                  {linkedAsset ? (
                    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                      {assetUrl(linkedAsset.relativePath) ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={assetUrl(linkedAsset.relativePath)}
                          alt={scene.title}
                          className="h-44 w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-44 w-full items-center justify-center text-xs text-slate-400">
                          이미지 미리보기 불러오는 중...
                        </div>
                      )}
                      <div className="flex items-center justify-between bg-white/95 px-3 py-2 text-xs">
                        <span className="truncate font-medium text-slate-700">
                          {linkedAsset.filename}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateScene(scene.id, {
                              imageAssetId: undefined,
                            })
                          }
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          연결 해제
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files[0];
                        if (f) {
                          void handleUploadAsset({
                            file: f,
                            category: "image",
                            sceneId: scene.id,
                          });
                        }
                      }}
                      className="flex h-32 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-center hover:border-indigo-400 hover:bg-indigo-50/30"
                    >
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void handleUploadAsset({
                              file: f,
                              category: "image",
                              sceneId: scene.id,
                            });
                          }
                        }}
                      />
                      <Upload className="h-5 w-5 text-slate-400" />
                      <span className="mt-1 text-xs font-semibold text-slate-600">
                        {isUploading
                          ? "저장 중..."
                          : "이미지 드래그 또는 클릭 업로드"}
                      </span>
                    </label>
                  )}

                  {imageAssets.length > 0 && !linkedAsset && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          handleUpdateScene(scene.id, {
                            imageAssetId: e.target.value,
                          });
                        }
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600"
                    >
                      <option value="">
                        또는 이미 올린 이미지에서 선택...
                      </option>
                      {imageAssets.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.filename}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Voice & BGM */}
      {subTab === "audio" && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Voice */}
            <div className="space-y-4">
              <CopyPromptCard
                title="목소리(TTS) 녹음·생성용 대본"
                badge="STEP 3-3"
                subtitle="Google AI Studio 음성 생성 등에 붙여넣고 MP3/WAV로 내려받아 아래에 올려 주세요."
                prompt={buildVoiceScriptText(project, episode)}
                tools={[
                  {
                    label: "Google AI Studio",
                    href: "https://aistudio.google.com/",
                  },
                ]}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const f = e.dataTransfer.files?.[0];
                  if (f) {
                    void handleUploadAsset({
                      file: f,
                      category: "voice",
                    });
                  }
                }}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Mic className="h-4 w-4 text-indigo-600" />
                    <h4 className="text-sm font-bold text-slate-900">
                      내레이션 음성 파일 (`03_voice`)
                    </h4>
                  </div>
                  {voiceAsset?.durationSec && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {voiceAsset.durationSec}초 자동 측정
                    </span>
                  )}
                </div>

                {voiceAsset ? (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-semibold text-slate-800">
                        {voiceAsset.filename}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAsset(voiceAsset.id)}
                        className="text-rose-600 hover:underline cursor-pointer"
                      >
                        삭제
                      </button>
                    </div>
                    {assetUrl(voiceAsset.relativePath) && (
                      <audio
                        controls
                        src={assetUrl(voiceAsset.relativePath)}
                        className="w-full"
                      />
                    )}
                    {voiceAsset.durationSec && episode.scenes.length > 0 && (
                      <button
                        type="button"
                        onClick={handleSyncDurationsToVoice}
                        className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        실측 길이({voiceAsset.durationSec}초)로 장면 시간 자동
                        동기화
                      </button>
                    )}
                  </div>
                ) : (
                  <label className="flex h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-indigo-400">
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void handleUploadAsset({
                            file: f,
                            category: "voice",
                          });
                        }
                      }}
                    />
                    <Upload className="h-5 w-5 text-slate-400" />
                    <span className="mt-1 text-xs font-semibold text-slate-600">
                      {uploadingKey === "voice:global"
                        ? "업로드 및 길이 측정 중..."
                        : "음성 파일(MP3/WAV/M4A) 드래그 또는 클릭 업로드"}
                    </span>
                  </label>
                )}
              </div>
            </div>

            {/* BGM */}
            <div className="space-y-4">
              <CopyPromptCard
                title="배경음악(BGM) 생성 프롬프트"
                badge="STEP 3-4"
                subtitle="Google Flow Music, Suno 등에 붙여넣어 보컬 없는 잔잔한 음악을 만들어 올려 주세요."
                prompt={buildBgmPrompt(project, episode, voiceAsset)}
                tools={[
                  {
                    label: "Google Flow",
                    href: "https://labs.google/fx/tools/music-fx",
                  },
                  { label: "Suno", href: "https://suno.com/" },
                ]}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const f = e.dataTransfer.files?.[0];
                  if (f) {
                    void handleUploadAsset({
                      file: f,
                      category: "bgm",
                    });
                  }
                }}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Music className="h-4 w-4 text-amber-600" />
                    <h4 className="text-sm font-bold text-slate-900">
                      배경음악 파일 (`04_bgm`)
                    </h4>
                  </div>
                  {bgmAsset?.durationSec && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      {bgmAsset.durationSec}초
                    </span>
                  )}
                </div>

                {bgmAsset ? (
                  <div className="space-y-3 rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-semibold text-slate-800">
                        {bgmAsset.filename}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAsset(bgmAsset.id)}
                        className="text-rose-600 hover:underline cursor-pointer"
                      >
                        삭제
                      </button>
                    </div>
                    {assetUrl(bgmAsset.relativePath) && (
                      <audio
                        controls
                        src={assetUrl(bgmAsset.relativePath)}
                        className="w-full"
                      />
                    )}
                    <div>
                      <div className="flex justify-between text-xs font-medium text-slate-600">
                        <span>BGM 볼륨 (내레이션 보호 권장: 14~18%)</span>
                        <span className="font-bold text-slate-900">
                          {Math.round((episode.bgmVolume ?? 0.16) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={0.5}
                        step={0.01}
                        value={episode.bgmVolume ?? 0.16}
                        onChange={(e) =>
                          onUpdateEpisode({
                            ...episode,
                            bgmVolume: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full accent-indigo-600"
                      />
                    </div>
                  </div>
                ) : (
                  <label className="flex h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-amber-400">
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void handleUploadAsset({
                            file: f,
                            category: "bgm",
                          });
                        }
                      }}
                    />
                    <Upload className="h-5 w-5 text-slate-400" />
                    <span className="mt-1 text-xs font-semibold text-slate-600">
                      {uploadingKey === "bgm:global"
                        ? "업로드 중..."
                        : "배경음악(MP3/WAV) 드래그 또는 클릭 업로드 (선택)"}
                    </span>
                  </label>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
