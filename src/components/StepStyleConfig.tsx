"use client";

import type { AspectRatio, StudioProject, StyleConfig } from "@/types/studio";
import {
  AUDIENCE_OPTIONS,
  COMPOSITION_OPTIONS,
  EMPHASIS_OPTIONS,
  FONT_COMBO_PRESETS,
  ILLUSTRATION_STYLE_OPTIONS,
  PALETTE_PRESETS,
  TEXT_ENTRANCE_OPTIONS,
  TRANSITION_OPTIONS,
  VISUAL_STYLE_OPTIONS,
} from "@/lib/constants";

interface StepStyleConfigProps {
  project: StudioProject;
  onUpdateStyle: (next: StyleConfig) => void;
  onNext: () => void;
}

export function StepStyleConfig({
  project,
  onUpdateStyle,
  onNext,
}: StepStyleConfigProps) {
  const s = project.style;

  function patch(partial: Partial<StyleConfig>) {
    onUpdateStyle({ ...s, ...partial });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              2. 내 것으로 적기 · 영상 스타일 및 연출 설계
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              여기서 고른 대상·색감·글꼴·화면 비율은 프롬프트 카드와 내장 HTML/MP4
              모션그래픽 엔진, 상영관 웹앱에 모두 자동 반영됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onNext}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            프롬프트 &amp; 에셋 허브로 →
          </button>
        </div>

        {/* Audience, Protagonist, Aspect Ratio, Duration */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              받는 사람 (대상)
            </label>
            <select
              value={s.audience}
              onChange={(e) => patch({ audience: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            >
              {AUDIENCE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">
              주인공 / 반복 상징
            </label>
            <input
              type="text"
              value={s.protagonist}
              onChange={(e) => patch({ protagonist: e.target.value })}
              placeholder="예: 연필 요정, 돋보기, 만년필"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">
              화면 비율 (HTML · MP4 공통)
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(["16:9", "9:16"] as AspectRatio[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => patch({ aspectRatio: ratio })}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    s.aspectRatio === ratio
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {ratio === "16:9" ? "16:9 가로형" : "9:16 쇼츠형"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">
              목표 영상 길이 (초)
            </label>
            <input
              type="number"
              min={20}
              max={300}
              value={s.targetDurationSec}
              onChange={(e) =>
                patch({ targetDurationSec: Number(e.target.value) || 60 })
              }
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            />
          </div>
        </div>

        {/* Visual Style & Illustration Style */}
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              장면 표현 방식
            </label>
            <select
              value={s.visualStyle}
              onChange={(e) => patch({ visualStyle: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {VISUAL_STYLE_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              일러스트 화풍 (이미지 프롬프트 통일 기준)
            </label>
            <select
              value={s.illustrationStyle}
              onChange={(e) => patch({ illustrationStyle: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {ILLUSTRATION_STYLE_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Color Palette Selector */}
        <div>
          <label className="block text-xs font-bold text-slate-700">
            색상 팔레트 (실제 HTML·MP4 영상 및 상영관 테마에 즉시 적용)
          </label>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PALETTE_PRESETS.map((p) => {
              const active = s.paletteId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => patch({ paletteId: p.id })}
                  className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition cursor-pointer ${
                    active
                      ? "border-indigo-600 bg-indigo-50/40 ring-2 ring-indigo-100"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex shrink-0 flex-col gap-1 pt-0.5">
                    <div className="flex gap-1">
                      <span
                        className="h-5 w-5 rounded-md border border-black/10"
                        style={{ backgroundColor: p.bg }}
                      />
                      <span
                        className="h-5 w-5 rounded-md border border-black/10"
                        style={{ backgroundColor: p.text }}
                      />
                      <span
                        className="h-5 w-5 rounded-md border border-black/10"
                        style={{ backgroundColor: p.accent }}
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      {p.name}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                      {p.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fonts */}
        <div>
          <label className="block text-xs font-bold text-slate-700">
            한글 글꼴 조합
          </label>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {FONT_COMBO_PRESETS.map((f) => {
              const active = s.fontComboId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => patch({ fontComboId: f.id })}
                  className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                    active
                      ? "border-indigo-600 bg-indigo-50/40 ring-2 ring-indigo-100"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{f.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {f.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Motion & Composition */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              전개 구성
            </label>
            <select
              value={s.composition}
              onChange={(e) => patch({ composition: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
            >
              {COMPOSITION_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              자막 등장 방식
            </label>
            <select
              value={s.textEntrance}
              onChange={(e) => patch({ textEntrance: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
            >
              {TEXT_ENTRANCE_OPTIONS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              핵심어 강조 방식
            </label>
            <select
              value={s.emphasis}
              onChange={(e) => patch({ emphasis: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
            >
              {EMPHASIS_OPTIONS.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              장면 전환 효과
            </label>
            <select
              value={s.transition}
              onChange={(e) => patch({ transition: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
            >
              {TRANSITION_OPTIONS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Mood, Rule, Optional School Identity */}
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              영상 분위기
            </label>
            <input
              type="text"
              value={s.mood}
              onChange={(e) => patch({ mood: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              꼭 지키고 싶은 연출 규칙
            </label>
            <input
              type="text"
              value={s.borrowedRule}
              onChange={(e) => patch({ borrowedRule: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600">
              학교·기관명 (선택)
            </label>
            <input
              type="text"
              value={s.schoolName}
              onChange={(e) => patch({ schoolName: e.target.value })}
              placeholder="예: ○○초등학교"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">
              학년도 (선택)
            </label>
            <input
              type="text"
              value={s.schoolYear}
              onChange={(e) => patch({ schoolYear: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">
              시기·학기 (선택)
            </label>
            <input
              type="text"
              value={s.semester}
              onChange={(e) => patch({ semester: e.target.value })}
              placeholder="예: 1학기 / 연수용"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
