"use client";

import { useState } from "react";
import {
  Film,
  Code2,
  Wand2,
  Play,
  Download,
  ExternalLink,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Upload,
} from "lucide-react";
import type { ChapterItem, EpisodeData, StudioProject } from "@/types/studio";
import { buildCustomHtmlVideoPrompt } from "@/lib/prompts";
import { buildMotionGraphicHtml } from "@/lib/html-motion-builder";
import { idbSaveProject } from "@/lib/browser-store";
import { CopyPromptCard } from "@/components/CopyPromptCard";

interface StepVideoStudioProps {
  runtimeMode: "local" | "vercel";
  assetUrlMap: Record<string, string>;
  project: StudioProject;
  chapter: ChapterItem;
  episode: EpisodeData;
  onUpdateEpisode: (next: EpisodeData) => void;
  onProjectChange: (next: StudioProject) => void;
  onNext: () => void;
}

export function StepVideoStudio({
  runtimeMode,
  assetUrlMap,
  project,
  chapter,
  episode,
  onUpdateEpisode,
  onProjectChange,
  onNext,
}: StepVideoStudioProps) {
  const isWebMode = runtimeMode === "vercel";
  const [buildingHtml, setBuildingHtml] = useState(false);
  const [renderingMp4, setRenderingMp4] = useState(false);
  const [quality, setQuality] = useState<"720p" | "1080p">("720p");
  const [fps, setFps] = useState<24 | 30>(24);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [previewHtmlDoc, setPreviewHtmlDoc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleBuildHtml() {
    setError(null);
    setStatusMsg(null);
    setBuildingHtml(true);
    try {
      if (isWebMode) {
        const html = buildMotionGraphicHtml({
          project,
          chapter,
          episode,
          assetBaseUrl: "./",
          assetUrlMap,
        });
        const relativePath = `05_video/${chapter.id}.html`;
        const updated = await idbSaveProject({
          ...project,
          episodes: {
            ...project.episodes,
            [chapter.id]: {
              ...episode,
              builtHtmlFile: relativePath,
            },
          },
        });
        onProjectChange(updated);
        setPreviewHtmlDoc(html);
        setPreviewNonce((n) => n + 1);
        setStatusMsg("HTML 모션 그래픽 영상을 생성했습니다!");
        return;
      }

      const res = await fetch(
        `/api/projects/${project.id}/episodes/${chapter.id}/build-html`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "HTML 영상 생성 실패");
      onProjectChange(data.project);
      if (typeof data.htmlContent === "string") {
        setPreviewHtmlDoc(data.htmlContent);
      }
      setPreviewNonce((n) => n + 1);
      setStatusMsg("HTML 모션 그래픽 영상을 생성했습니다!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "HTML 빌드 오류");
    } finally {
      setBuildingHtml(false);
    }
  }

  async function handleRenderMp4() {
    if (isWebMode) {
      setError(
        "실제 MP4 파일 렌더링(Chrome + FFmpeg)은 PC 로컬 실행 모드(start-studio.bat)에서 지원됩니다. 웹 모드에서는 HTML 모션 그래픽 생성 및 6단계 상영관 웹앱·Vercel 배포를 이용해 주세요."
      );
      return;
    }
    setError(null);
    setStatusMsg(null);
    setRenderingMp4(true);
    try {
      const res = await fetch(
        `/api/projects/${project.id}/episodes/${chapter.id}/render-mp4`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quality, fps }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "MP4 렌더링 실패");
      onProjectChange(data.project);
      setPreviewNonce((n) => n + 1);
      const mb = (data.sizeBytes / 1024 / 1024).toFixed(2);
      setStatusMsg(
        `실제 MP4 파일 렌더링 완료! (${data.durationSec}초 · ${mb} MB)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "MP4 렌더링 오류");
    } finally {
      setRenderingMp4(false);
    }
  }

  function handleCustomHtmlFileUpload(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      onUpdateEpisode({
        ...episode,
        htmlMode: "custom",
        customHtml: text,
      });
    };
    reader.readAsText(file, "utf-8");
  }

  const htmlPreviewUrl =
    !isWebMode && episode.builtHtmlFile
      ? `/api/projects/${project.id}/files/${episode.builtHtmlFile}?v=${previewNonce}`
      : null;

  const mp4Url =
    !isWebMode && episode.mp4File
      ? `/api/projects/${project.id}/files/${episode.mp4File}?v=${previewNonce}`
      : null;

  const isPortrait = project.style.aspectRatio === "9:16";

  return (
    <div className="space-y-6">
      {/* Mode Selector & Action Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              4. 영상 제작 · HTML 모션 그래픽 &amp; 실제 MP4 렌더링
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              수집한 대본·이미지·음성·BGM으로 인터랙티브 HTML 영상을 즉시 조립하거나,
              Claude/Gemini가 만든 HTML을 가져온 뒤 실제 MP4 파일까지 한 번에
              뽑아낼 수 있습니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onNext}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            5단계 · 원문 대조 &amp; QA 검증 →
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onUpdateEpisode({ ...episode, htmlMode: "auto" })}
            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition cursor-pointer ${
              episode.htmlMode === "auto"
                ? "border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-100"
                : "border-slate-200 hover:bg-slate-50"
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Wand2 className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">
                모드 A · 스튜디오 자동 조립 (추천)
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                3단계에서 모은 장면·이미지·음성·BGM과 2단계 스타일(팔레트·글꼴·비율)로
                깨짐 없는 모션 그래픽 HTML을 1초 만에 자동 생성합니다.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdateEpisode({ ...episode, htmlMode: "custom" })}
            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition cursor-pointer ${
              episode.htmlMode === "custom"
                ? "border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-100"
                : "border-slate-200 hover:bg-slate-50"
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Code2 className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">
                모드 B · Claude / Gemini 생성 HTML 가져오기
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                더 개성 있는 맞춤 연출이 필요할 때 프롬프트를 복사해 AI가 만든
                단일 HTML 코드를 붙여넣고 MP4로 변환합니다.
              </p>
            </div>
          </button>
        </div>

        {episode.htmlMode === "custom" && (
          <div className="space-y-4 pt-2">
            <CopyPromptCard
              title="맞춤 HTML 모션 그래픽 생성 프롬프트 (실측 음성 길이·에셋 경로 자동 포함)"
              badge="CUSTOM HTML"
              subtitle="Claude/Gemini가 window.__STUDIO_SEEK__ 훅을 포함해 생성하면 MP4 변환도 완벽히 호환됩니다."
              prompt={buildCustomHtmlVideoPrompt(
                project,
                chapter,
                episode,
                project.assets
              )}
              defaultCollapsed
            />

            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  AI가 생성한 HTML 코드 붙여넣기 또는 파일 불러오기
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" /> .html 파일 열기
                  <input
                    type="file"
                    accept=".html,text/html"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCustomHtmlFileUpload(f);
                    }}
                  />
                </label>
              </div>
              <textarea
                rows={7}
                value={episode.customHtml}
                onChange={(e) =>
                  onUpdateEpisode({ ...episode, customHtml: e.target.value })
                }
                placeholder="<!DOCTYPE html>..."
                className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {statusMsg}
          </div>
        )}
      </div>

      {/* Dual Output Grid: HTML Motion Graphic & MP4 File */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. HTML Motion Graphic Panel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                ① 웹 모션 그래픽 (HTML)
              </h3>
              <p className="text-xs text-slate-500">
                저장 위치: `05_video/{chapter.id}.html`
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={buildingHtml}
                onClick={handleBuildHtml}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {buildingHtml ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                HTML 생성 / 새로고침
              </button>
              {htmlPreviewUrl ? (
                <a
                  href={htmlPreviewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  새 탭 <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : previewHtmlDoc ? (
                <button
                  type="button"
                  onClick={() => {
                    const url = URL.createObjectURL(
                      new Blob([previewHtmlDoc], {
                        type: "text/html;charset=utf-8",
                      })
                    );
                    window.open(url, "_blank", "noopener,noreferrer");
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  새 탭 <ExternalLink className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center rounded-2xl bg-slate-950 p-3 min-h-[340px]">
            {previewHtmlDoc ? (
              <iframe
                key={`doc-${previewNonce}`}
                srcDoc={previewHtmlDoc}
                title="HTML Motion Preview"
                className={`rounded-xl bg-black border border-white/10 ${
                  isPortrait
                    ? "h-[520px] w-[293px]"
                    : "aspect-video w-full"
                }`}
              />
            ) : htmlPreviewUrl ? (
              <iframe
                key={previewNonce}
                src={htmlPreviewUrl}
                title="HTML Motion Preview"
                className={`rounded-xl bg-black border border-white/10 ${
                  isPortrait
                    ? "h-[520px] w-[293px]"
                    : "aspect-video w-full"
                }`}
              />
            ) : (
              <div className="text-center text-xs text-slate-400 space-y-2">
                <Play className="mx-auto h-8 w-8 text-slate-500" />
                <p>
                  &lsquo;HTML 생성 / 새로고침&rsquo; 버튼을 누르면 즉시 재생
                  가능한 모션 그래픽 영상이 만들어집니다.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* 2. Real MP4 Renderer Panel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                ② 실제 MP4 영상 파일 (로컬 FFmpeg)
              </h3>
              <p className="text-xs text-slate-500">
                저장 위치: `05_video/{chapter.id}.mp4` · H.264 + AAC 오디오 합성
              </p>
            </div>
            {mp4Url && (
              <a
                href={mp4Url}
                download={`${chapter.title}.mp4`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" /> MP4 다운로드
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-slate-600">해상도:</span>
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as "720p" | "1080p")}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold"
              >
                <option value="720p">720p HD (빠름)</option>
                <option value="1080p">1080p Full HD (선명)</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-slate-600">FPS:</span>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value) as 24 | 30)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold"
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
              </select>
            </div>
            <button
              type="button"
              disabled={renderingMp4}
              onClick={handleRenderMp4}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {renderingMp4 ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  MP4 인코딩 중...
                </>
              ) : (
                <>
                  <Film className="h-3.5 w-3.5" /> MP4 렌더링 시작
                </>
              )}
            </button>
          </div>

          <div className="flex flex-1 items-center justify-center rounded-2xl bg-slate-950 p-3 min-h-[340px]">
            {renderingMp4 ? (
              <div className="text-center text-xs text-slate-300 space-y-2">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-400" />
                <p className="font-semibold">
                  Chromium 프레임 캡처 + FFmpeg 오디오 합성 중...
                </p>
                <p className="text-slate-400">
                  영상 길이에 따라 15초~1분 정도 소요될 수 있습니다.
                </p>
              </div>
            ) : mp4Url ? (
              <video
                key={mp4Url}
                src={mp4Url}
                controls
                playsInline
                className={`rounded-xl bg-black ${
                  isPortrait
                    ? "h-[520px] w-[293px]"
                    : "aspect-video w-full"
                }`}
              />
            ) : (
              <div className="text-center text-xs text-slate-400 space-y-2">
                <Film className="mx-auto h-8 w-8 text-slate-500" />
                <p>
                  &lsquo;MP4 렌더링 시작&rsquo;을 누르면 유튜브·수업 PPT·메신저에
                  바로 공유할 수 있는 `.mp4` 파일이 생성됩니다.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
