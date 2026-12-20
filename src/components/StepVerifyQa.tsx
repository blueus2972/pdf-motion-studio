"use client";

import { useState } from "react";
import {
  CheckSquare,
  Square,
  Monitor,
  Smartphone,
  Copy,
  Check,
  ShieldCheck,
  AlertTriangle,
  Wrench,
} from "lucide-react";
import type {
  ChapterItem,
  EpisodeData,
  StudioProject,
  VerificationRecord,
} from "@/types/studio";
import { TROUBLESHOOTING_ITEMS, VERIFICATION_CHECKLIST } from "@/lib/constants";
import { buildVerificationPrompt } from "@/lib/prompts";
import { buildMotionGraphicHtml } from "@/lib/html-motion-builder";
import { CopyPromptCard } from "@/components/CopyPromptCard";

interface StepVerifyQaProps {
  runtimeMode: "local" | "vercel";
  assetUrlMap: Record<string, string>;
  project: StudioProject;
  chapter: ChapterItem;
  episode: EpisodeData;
  onUpdateVerification: (next: VerificationRecord) => void;
  onNext: () => void;
}

export function StepVerifyQa({
  runtimeMode,
  assetUrlMap,
  project,
  chapter,
  episode,
  onUpdateVerification,
  onNext,
}: StepVerifyQaProps) {
  const isWebMode = runtimeMode === "vercel";
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [copiedRecord, setCopiedRecord] = useState(false);
  const [copiedFixId, setCopiedFixId] = useState<number | null>(null);

  const v = project.verification;
  const voiceAsset = project.assets.find((a) => a.id === episode.voiceAssetId);
  const missingImages = episode.scenes.filter((s) => !s.imageAssetId).length;
  const htmlPreviewUrl =
    !isWebMode && episode.builtHtmlFile
      ? `/api/projects/${project.id}/files/${episode.builtHtmlFile}`
      : null;
  const webPreviewHtmlDoc = isWebMode
    ? buildMotionGraphicHtml({
        project,
        chapter,
        episode,
        assetBaseUrl: "./",
        assetUrlMap,
      })
    : null;

  const checkedCount = VERIFICATION_CHECKLIST.filter(
    (item) => v.checks[item.id]
  ).length;

  function toggleCheck(id: string) {
    onUpdateVerification({
      ...v,
      checks: {
        ...v.checks,
        [id]: !v.checks[id],
      },
    });
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
  }

  async function handleCopyRecord() {
    const lines = [
      `[검증 기록] ${project.name} · ${chapter.title} (${chapter.startPage}~${chapter.endPage}쪽)`,
      `체크 완료: ${checkedCount} / ${VERIFICATION_CHECKLIST.length}`,
      "",
      ...VERIFICATION_CHECKLIST.map(
        (item) => `${v.checks[item.id] ? "[x]" : "[ ]"} ${item.label}`
      ),
      "",
      `- 수정한 점: ${v.correctedNote || "(없음)"}`,
      `- 미확인/남은 점: ${v.remainingNote || "(없음)"}`,
      `- 생성형 AI 활용 고지: ${v.aiUsageNote || project.webapp.aiDisclosure}`,
    ].join("\n");
    await copyText(lines);
    setCopiedRecord(true);
    setTimeout(() => setCopiedRecord(false), 1800);
  }

  return (
    <div className="space-y-6">
      {/* Header & Automated QA Checks */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              5. 검증하기 · 원문 대조 &amp; 모바일 사전 점검
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              AI가 &ldquo;확인했다&rdquo;고 말한 것은 증거가 아닙니다. PDF 원문과
              실제 재생 화면(데스크톱·모바일)을 나란히 놓고 직접 확인하세요.
            </p>
          </div>
          <button
            type="button"
            onClick={onNext}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            6단계 · 상영관 웹앱 &amp; Vercel 배포 →
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] font-semibold text-slate-500">
              HTML 모션 영상
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-bold">
              {episode.builtHtmlFile ? (
                <span className="text-emerald-700">✓ 생성됨</span>
              ) : (
                <span className="text-amber-700">△ 4단계에서 생성 필요</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] font-semibold text-slate-500">
              MP4 영상 파일
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-bold">
              {episode.mp4File ? (
                <span className="text-emerald-700">✓ 렌더링 완료</span>
              ) : (
                <span className="text-slate-500">미생성 (선택 가능)</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] font-semibold text-slate-500">
              장면 이미지 연결
            </div>
            <div className="mt-1 text-xs font-bold">
              {episode.scenes.length === 0 ? (
                <span className="text-amber-700">장면 없음</span>
              ) : missingImages === 0 ? (
                <span className="text-emerald-700">
                  ✓ 전체 {episode.scenes.length}장면 연결
                </span>
              ) : (
                <span className="text-amber-700">
                  {missingImages}장면 기본 그래픽 사용
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] font-semibold text-slate-500">
              내레이션 음성
            </div>
            <div className="mt-1 text-xs font-bold">
              {voiceAsset ? (
                <span className="text-emerald-700">
                  ✓ {voiceAsset.durationSec ? `${voiceAsset.durationSec}초` : "등록됨"}
                </span>
              ) : (
                <span className="text-amber-700">△ 미등록 (무음)</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Split-Screen: Original PDF Text vs Live Preview (Desktop / Mobile) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              원문 PDF 텍스트 ({chapter.title} · {chapter.startPage}~
              {chapter.endPage}쪽)
            </h3>
            <span className="text-[11px] text-slate-500">
              쪽수·수치·핵심어 대조용
            </span>
          </div>
          <pre className="mt-3 max-h-[430px] flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
            {chapter.rawText || "(원문 텍스트가 비어 있습니다.)"}
          </pre>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              실시간 화면 점검 (잘림·겹침 확인)
            </h3>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setDevice("desktop")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  device === "desktop"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                <Monitor className="h-3.5 w-3.5" /> 데스크톱
              </button>
              <button
                type="button"
                onClick={() => setDevice("mobile")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  device === "mobile"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" /> 모바일(375px)
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-1 items-center justify-center rounded-xl bg-slate-950 p-3 min-h-[410px]">
            {webPreviewHtmlDoc ? (
              <iframe
                srcDoc={webPreviewHtmlDoc}
                title="QA Preview"
                className={`rounded-xl border border-white/15 bg-black transition-all ${
                  device === "mobile"
                    ? "h-[460px] w-[260px]"
                    : "aspect-video w-full"
                }`}
              />
            ) : htmlPreviewUrl ? (
              <iframe
                src={htmlPreviewUrl}
                title="QA Preview"
                className={`rounded-xl border border-white/15 bg-black transition-all ${
                  device === "mobile"
                    ? "h-[460px] w-[260px]"
                    : "aspect-video w-full"
                }`}
              />
            ) : (
              <div className="text-center text-xs text-slate-400">
                <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-amber-400" />
                4단계에서 먼저 HTML 영상을 생성해 주세요.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Verification Prompt */}
      <CopyPromptCard
        title="AI 원문 대조 검증 프롬프트 (수정 금지 · 보고서만 요청)"
        badge="QA PROMPT"
        subtitle="복사해 Claude/Gemini 대화에 붙여넣으면 원문과 대본의 불일치를 표로 찾아줍니다."
        prompt={buildVerificationPrompt(chapter, episode)}
        defaultCollapsed
      />

      {/* Human Checklist & Verification Notes */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">
              사람이 직접 확인하는 체크리스트 ({checkedCount}/
              {VERIFICATION_CHECKLIST.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={handleCopyRecord}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            {copiedRecord ? (
              <>
                <Check className="h-3.5 w-3.5" /> 검증 기록 복사됨
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> 검증 기록 복사
              </>
            )}
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {VERIFICATION_CHECKLIST.map((item) => {
            const checked = Boolean(v.checks[item.id]);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleCheck(item.id)}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                  checked
                    ? "border-emerald-300 bg-emerald-50/60 text-emerald-950 font-semibold"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {checked ? (
                  <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              고친 부분 기록
            </label>
            <textarea
              rows={3}
              value={v.correctedNote}
              onChange={(e) =>
                onUpdateVerification({ ...v, correctedNote: e.target.value })
              }
              placeholder="예: 3번 장면 쪽수 오타 수정, BGM 볼륨 16%로 낮춤"
              className="mt-1.5 w-full rounded-xl border border-slate-200 p-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              아직 못 고쳤거나 미확인인 점
            </label>
            <textarea
              rows={3}
              value={v.remainingNote}
              onChange={(e) =>
                onUpdateVerification({ ...v, remainingNote: e.target.value })
              }
              placeholder="예: 아이폰 사파리 실기기 최종 재생 확인 예정"
              className="mt-1.5 w-full rounded-xl border border-slate-200 p-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              생성형 AI 활용 고지 문구
            </label>
            <textarea
              rows={3}
              value={v.aiUsageNote}
              onChange={(e) =>
                onUpdateVerification({ ...v, aiUsageNote: e.target.value })
              }
              className="mt-1.5 w-full rounded-xl border border-slate-200 p-2.5 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Troubleshooting Quick Fix Prompts */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <Wrench className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-bold text-slate-900">
            자주 겪는 12가지 문제 · 고치는 말 바로 복사
          </h3>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {TROUBLESHOOTING_ITEMS.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">
                  {item.id}. {item.symptom}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {item.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await copyText(item.fixPrompt);
                  setCopiedFixId(item.id);
                  setTimeout(() => setCopiedFixId(null), 1600);
                }}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                  copiedFixId === item.id
                    ? "bg-emerald-600 text-white"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                }`}
              >
                {copiedFixId === item.id ? "복사됨" : "고치는 말 복사"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
