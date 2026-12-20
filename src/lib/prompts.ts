import type {
  AssetFile,
  ChapterItem,
  EpisodeData,
  StoryboardScene,
  StudioProject,
} from "@/types/studio";
import {
  EMPHASIS_OPTIONS,
  FONT_COMBO_PRESETS,
  PALETTE_PRESETS,
  TEXT_ENTRANCE_OPTIONS,
  TRANSITION_OPTIONS,
} from "@/lib/constants";
import { extractJsonFromText } from "@/lib/json-utils";

function shortRandId(): string {
  return Math.random().toString(36).slice(2, 8);
}

function getPaletteInfo(project: StudioProject) {
  const preset =
    PALETTE_PRESETS.find((p) => p.id === project.style.paletteId) ||
    PALETTE_PRESETS[0];
  return preset;
}

function getFontInfo(project: StudioProject) {
  return (
    FONT_COMBO_PRESETS.find((f) => f.id === project.style.fontComboId) ||
    FONT_COMBO_PRESETS[0]
  );
}

export function buildChapterStructurePrompt(project: StudioProject): string {
  const previewPages = project.pages
    .map((p) => {
      const snippet = p.text.replace(/\s+/g, " ").slice(0, 260);
      return `- ${p.pageNumber}쪽: ${snippet || "(텍스트 적음/이미지 위주 페이지)"}`;
    })
    .join("\n");

  return [
    "너는 교육·정보 자료 PDF를 짧은 모션 그래픽 영상 시리즈로 기획하는 편집자야.",
    `자료명: ${project.sourcePdf?.filename || project.name} (총 ${project.pages.length}쪽)`,
    "",
    "아래 페이지별 미리보기를 바탕으로 전체 자료를 영상화하기 좋은 챕터(4~12개)로 묶어 정리해 줘.",
    "주의: 원문에 없는 쪽수나 내용을 지어내지 말고, 각 챕터의 실제 페이지 범위(startPage~endPage)를 정확히 적어 줘.",
    "",
    "반드시 아래 JSON 형식만 코드블록으로 출력해 줘(앱에 바로 붙여넣어 가져올 예정):",
    "```json",
    "{",
    '  "chapters": [',
    "    {",
    '      "title": "챕터 제목 (20자 내외)",',
    '      "startPage": 1,',
    '      "endPage": 3,',
    '      "summary": "이 챕터의 핵심 내용을 1~2문장으로 요약",',
    '      "keyPoints": ["핵심 포인트 1", "핵심 포인트 2", "핵심 포인트 3"]',
    "    }",
    "  ]",
    "}",
    "```",
    "",
    "=== 페이지별 텍스트 미리보기 ===",
    previewPages.slice(0, 12000),
  ].join("\n");
}

export function buildStoryboardPrompt(
  project: StudioProject,
  chapter: ChapterItem,
  episode: EpisodeData,
  voiceAsset?: AssetFile
): string {
  const palette = getPaletteInfo(project);
  const font = getFontInfo(project);
  const targetSec = voiceAsset?.durationSec
    ? Math.round(voiceAsset.durationSec)
    : project.style.targetDurationSec || 60;

  const entranceLabel =
    TEXT_ENTRANCE_OPTIONS.find((t) => t.id === project.style.textEntrance)
      ?.label || project.style.textEntrance;
  const emphasisLabel =
    EMPHASIS_OPTIONS.find((e) => e.id === project.style.emphasis)?.label ||
    project.style.emphasis;
  const transitionLabel =
    TRANSITION_OPTIONS.find((t) => t.id === project.style.transition)?.label ||
    project.style.transition;

  const schoolContext = [
    project.style.schoolName,
    project.style.schoolYear && `${project.style.schoolYear}학년도`,
    project.style.semester,
  ]
    .filter(Boolean)
    .join(" ");

  return [
    "너는 1분 내외 인포모션(모션 그래픽) 영상의 수석 기획자이자 카피라이터야.",
    "아래 원문을 바탕으로 시청자가 핵심 1가지를 정확히 기억하는 장면별 대본과 스토리보드를 작성해 줘.",
    "",
    "## 1. 기획 조건",
    `- 대상(받는 사람): ${project.style.audience}`,
    `- 주인공/안내 캐릭터: ${project.style.protagonist || "없음"}`,
    `- 목표 총 길이: 약 ${targetSec}초 ${
      voiceAsset?.durationSec
        ? `(실제 업로드된 음성 길이 ${voiceAsset.durationSec}초 기준!)`
        : "(한글 내레이션 기준 약 4.2~4.8음절/초)"
    }`,
    `- 화면 비율: ${project.style.aspectRatio}`,
    `- 전개 구성: ${project.style.composition}`,
    `- 화면 스타일: ${project.style.visualStyle} / 일러스트 화풍: ${project.style.illustrationStyle}`,
    `- 색상 팔레트: ${palette.name} (배경 ${palette.bg}, 강조 ${palette.accent}) ${project.style.customPalette}`,
    `- 글꼴 조합: ${font.name} ${project.style.customFont}`,
    `- 자막 등장: ${entranceLabel} / 핵심 강조: ${emphasisLabel} / 장면 전환: ${transitionLabel}`,
    `- 분위기: ${project.style.mood}`,
    `- 지키고 싶은 규칙: ${project.style.borrowedRule}`,
    schoolContext ? `- 학교/시기 표기: ${schoolContext}` : "",
    episode.oneLineMessage ? `- 꼭 남길 한 문장: ${episode.oneLineMessage}` : "",
    "",
    "## 2. 엄격한 제작 규칙",
    "1) 원문에 없는 학년·쪽수·수치·기관명을 절대 임의로 지어내지 말 것.",
    "2) 한 장면(scene)은 5~9초 분량, 총 6~9개 장면으로 구성하고 durationSec 합계가 목표 총 길이와 거의 일치하게 맞출 것.",
    "3) 화면 문구(headline)는 18자 이내로 짧고 강하게, 핵심 낱말(highlightWords)은 1~2개만 선정할 것.",
    "4) imagePrompt는 영문으로 작성하며, 반드시 'no text, no typography, no watermark'를 포함하고 모든 장면에서 화풍·색감·주인공 외형을 일관되게 유지할 것.",
    "5) layout은 hero-bottom, split-left, split-right, quote-center, bullet-card 중 장면에 가장 잘 맞는 값을 고를 것.",
    "",
    "## 3. 출력 형식 (아래 JSON만 코드블록으로 출력 — 앱에 바로 붙여넣기 함)",
    "```json",
    "{",
    '  "title": "영상 제목",',
    '  "oneLineMessage": "시청자가 기억할 한 문장",',
    '  "scenes": [',
    "    {",
    '      "title": "장면 1 소제목",',
    '      "headline": "화면에 크게 띄울 짧은 핵심 문장",',
    '      "narration": "성우/TTS가 자연스럽게 읽을 구어체 대본",',
    '      "highlightWords": ["강조어1"],',
    '      "imagePrompt": "Consistent style prompt in English..., no text, no typography, no watermark",',
    '      "durationSec": 8,',
    '      "transition": "fade-slide",',
    '      "layout": "split-right"',
    "    }",
    "  ]",
    "}",
    "```",
    "",
    `## 4. 원본 자료 (${chapter.title} · ${chapter.startPage}~${chapter.endPage}쪽)`,
    chapter.rawText.slice(0, 9000),
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildImagePromptsText(
  project: StudioProject,
  episode: EpisodeData
): string {
  const palette = getPaletteInfo(project);
  const styleHeader = [
    `[공통 이미지 스타일 가이드 — 모든 장면 일관성 유지]`,
    `- Visual Style: ${project.style.visualStyle}, ${project.style.illustrationStyle}`,
    `- Protagonist: ${project.style.protagonist || "minimal editorial icon"}`,
    `- Color Palette: background ${palette.bg}, primary text/ink ${palette.text}, accent ${palette.accent}`,
    `- Aspect Ratio: ${project.style.aspectRatio}`,
    `- Hard Rule: NO text, NO letters, NO numbers, NO speech bubbles, NO watermarks. Clean editorial illustration.`,
    "",
  ].join("\n");

  if (episode.scenes.length === 0) {
    return `${styleHeader}먼저 [대본·장면 기획] 탭에서 스토리보드를 가져오면 장면별 이미지 프롬프트가 자동으로 생성됩니다.`;
  }

  const perScene = episode.scenes
    .map(
      (s, i) =>
        `### 장면 ${i + 1}: ${s.title} (${s.durationSec}초)\n${s.imagePrompt}\nStyle lock: ${project.style.illustrationStyle}, palette ${palette.bg} and ${palette.accent}, aspect ratio ${project.style.aspectRatio}, no text, no letters, no watermark.`
    )
    .join("\n\n");

  return `${styleHeader}${perScene}`;
}

export function buildVoiceScriptText(
  project: StudioProject,
  episode: EpisodeData
): string {
  const narrationLines =
    episode.scenes.length > 0
      ? episode.scenes.map((s) => s.narration.trim()).filter(Boolean)
      : episode.scriptRaw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

  const joined = narrationLines.join("\n\n");

  return [
    `[TTS / Google AI Studio 음성 생성 지침]`,
    `- 대상 청자: ${project.style.audience}`,
    `- 톤 & 속도: ${project.style.mood} / 또렷한 발음, 문단 사이 0.4초 여유`,
    `- 권장 파일 형식: MP3 또는 WAV (생성 후 아래 '음성 업로드' 영역에 올리면 길이가 자동 측정됩니다)`,
    "",
    "=== 그대로 복사해서 읽힐 내레이션 대본 ===",
    joined || "(장면 대본을 먼저 입력하거나 가져와 주세요.)",
  ].join("\n");
}

export function buildBgmPrompt(
  project: StudioProject,
  episode: EpisodeData,
  voiceAsset?: AssetFile
): string {
  const duration = Math.ceil(
    voiceAsset?.durationSec ||
      episode.scenes.reduce((acc, s) => acc + s.durationSec, 0) ||
      project.style.targetDurationSec ||
      60
  );

  return [
    `[Google Flow Music / Suno / Udio 배경음악 프롬프트]`,
    `Create an instrumental-only background track (no vocals, no lyrics) for an educational motion-graphics video.`,
    `- Target audience: ${project.style.audience}`,
    `- Mood: ${project.style.mood}`,
    `- Duration: around ${duration + 5} seconds with a gentle fade-out at the end`,
    `- Arrangement: light marimba/acoustic piano/soft synth pluck, steady warm pulse around 104-112 BPM, clean mid-range space left open so Korean voiceover narration stays crystal clear.`,
    `- Avoid: loud drums, heavy distortion, sudden drops, vocals.`,
  ].join("\n");
}

export function buildCustomHtmlVideoPrompt(
  project: StudioProject,
  chapter: ChapterItem,
  episode: EpisodeData,
  assets: AssetFile[]
): string {
  const palette = getPaletteInfo(project);
  const font = getFontInfo(project);
  const voice = assets.find((a) => a.id === episode.voiceAssetId);
  const bgm = assets.find((a) => a.id === episode.bgmAssetId);

  const totalSec =
    voice?.durationSec ||
    episode.scenes.reduce((acc, s) => acc + s.durationSec, 0) ||
    project.style.targetDurationSec;

  const sceneSpec = episode.scenes
    .map((s, idx) => {
      const img = assets.find((a) => a.id === s.imageAssetId);
      return `  ${idx + 1}) [${s.durationSec}s] 제목="${s.title}" | 화면문구="${s.headline}" | 강조어=${JSON.stringify(
        s.highlightWords
      )} | 이미지경로="${img ? `./${img.relativePath}` : "(도형/아이콘)"}" | 대본="${s.narration}"`;
    })
    .join("\n");

  return [
    "너는 HTML5/CSS/JS 기반 인터랙티브 모션 그래픽 영상 제작 전문가야.",
    "아래 명세에 따라 브라우저에서 즉시 재생되는 **단일 `index.html` 파일**을 작성해 줘.",
    "",
    "## 기술 필수 요구사항 (매우 중요)",
    "1) 외부 빌드 도구 없이 순수 HTML/CSS/Vanilla JS 단일 파일로 완성할 것.",
    `2) 화면 비율: ${project.style.aspectRatio} (375px 스마트폰과 1920x1080 데스크톱 모두 잘림 없이 반응형 축소/확대).`,
    `3) 색상: 배경 ${palette.bg}, 카드 ${palette.surface}, 글자 ${palette.text}, 보조 ${palette.muted}, 강조 ${palette.accent}.`,
    `4) 글꼴: ${font.googleFontsHref} 로드 후 제목 ${font.headingFamily}, 본문 ${font.bodyFamily}.`,
    `5) 총 길이: ${totalSec}초. requestAnimationFrame + 단일 currentTime(초) 타임라인으로 재생/일시정지/처음부터/진행바 이동을 완벽히 동기화할 것.`,
    "6) **MP4 자동 렌더링 호환 훅(필수)**: window.__STUDIO_SEEK__(seconds) 함수를 노출해 주면 로컬 MP4 렌더러가 임의의 시각 프레임을 100% 정확하게 캡처할 수 있음!",
    "7) 첫 화면에 '소리 켜고 재생하기' 버튼을 두어 모바일(iOS Safari) 오디오 정책을 통과할 것.",
    voice ? `8) 음성 파일 경로: "./${voice.relativePath}" (실제 길이 ${voice.durationSec ?? "미측정"}초)` : "8) 음성 파일 미등록 (무음 타임라인 재생)",
    bgm ? `9) 배경음악 경로: "./${bgm.relativePath}" (볼륨 ${episode.bgmVolume} 유지, 마지막 2초 페이드아웃)` : "9) 배경음악 없음",
    "",
    `## 장면 구성 (${chapter.title})`,
    sceneSpec || "(장면이 비어 있습니다. 아래 대본을 6~8개 장면으로 나눠 구성하세요.)",
    "",
    episode.scriptRaw ? `## 전체 대본 참고\n${episode.scriptRaw}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildVerificationPrompt(
  chapter: ChapterItem,
  episode: EpisodeData
): string {
  const sceneSummary = episode.scenes
    .map(
      (s, i) =>
        `장면 ${i + 1} (${s.durationSec}초): [화면] ${s.headline} / [대본] ${s.narration}`
    )
    .join("\n");

  return [
    "아직 수정하지 말고, 아래 [원본 PDF 텍스트]와 [영상 대본/화면 문구]를 1:1로 엄격하게 대조해서 검증 보고서만 작성해 줘.",
    "",
    "다음 5가지를 반드시 표로 점검해 줘:",
    "1) 사실/수치/쪽수/학년 오류 또는 원문에 없는 임의 추가 내용",
    "2) 과도한 축약으로 원문 취지가 바뀐 표현",
    "3) 화면 문구가 18자를 넘겨 가독성이 떨어지는 장면",
    "4) 대본 길이에 비해 durationSec가 너무 짧거나 긴 장면 (초당 4.5음절 기준)",
    "5) 출처 표기·저작권·개인정보 점검 사항",
    "",
    `=== 원본 PDF (${chapter.title}, ${chapter.startPage}~${chapter.endPage}쪽) ===`,
    chapter.rawText.slice(0, 7000),
    "",
    "=== 현재 영상 장면 및 대본 ===",
    sceneSummary || episode.scriptRaw || "(대본 없음)",
  ].join("\n");
}

export function parseStoryboardImport(
  rawInput: string,
  fallbackTotalSec = 60
): {
  title?: string;
  oneLineMessage?: string;
  scriptRaw: string;
  scenes: StoryboardScene[];
} {
  const parsed = extractJsonFromText(rawInput) as
    | {
        title?: string;
        oneLineMessage?: string;
        scenes?: Array<Record<string, unknown>>;
      }
    | Array<Record<string, unknown>>;

  const rawScenes = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.scenes)
    ? parsed.scenes
    : [];

  if (rawScenes.length === 0) {
    throw new Error("scenes 배열을 찾을 수 없습니다. JSON 형식을 확인해 주세요.");
  }

  const validLayouts = new Set([
    "hero-bottom",
    "split-left",
    "split-right",
    "quote-center",
    "bullet-card",
  ]);

  const defaultDur = Math.max(4, Math.round(fallbackTotalSec / rawScenes.length));

  const scenes: StoryboardScene[] = rawScenes.map((item, idx) => {
    const layoutRaw = String(item.layout || "split-right");
    const layout = (
      validLayouts.has(layoutRaw) ? layoutRaw : "split-right"
    ) as StoryboardScene["layout"];

    const highlights = Array.isArray(item.highlightWords)
      ? item.highlightWords.map((w) => String(w).trim()).filter(Boolean)
      : typeof item.highlightWords === "string"
      ? item.highlightWords
          .split(",")
          .map((w) => w.trim())
          .filter(Boolean)
      : [];

    const dur = Number(item.durationSec ?? item.duration ?? defaultDur);

    return {
      id: `sc_${idx + 1}_${shortRandId()}`,
      order: idx + 1,
      title: String(item.title || `장면 ${idx + 1}`).trim(),
      headline: String(
        item.headline || item.screenText || item.title || `장면 ${idx + 1}`
      ).trim(),
      narration: String(item.narration || item.script || "").trim(),
      highlightWords: highlights,
      imagePrompt: String(item.imagePrompt || item.image_prompt || "").trim(),
      durationSec: Number.isFinite(dur) && dur >= 2 ? Math.round(dur * 10) / 10 : defaultDur,
      transition: String(item.transition || "fade-slide"),
      layout,
    };
  });

  const scriptRaw = scenes
    .map((s, idx) => `[장면 ${idx + 1} · ${s.title}]\n${s.narration}`)
    .join("\n\n");

  return {
    title: !Array.isArray(parsed) && parsed?.title ? String(parsed.title) : undefined,
    oneLineMessage:
      !Array.isArray(parsed) && parsed?.oneLineMessage
        ? String(parsed.oneLineMessage)
        : undefined,
    scriptRaw,
    scenes,
  };
}

export function rebalanceSceneDurations(
  scenes: StoryboardScene[],
  totalDurationSec: number
): StoryboardScene[] {
  if (scenes.length === 0 || !Number.isFinite(totalDurationSec) || totalDurationSec <= 0) {
    return scenes;
  }
  const weights = scenes.map((s) => Math.max(12, s.narration.replace(/\s+/g, "").length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let allocated = 0;
  return scenes.map((scene, idx) => {
    if (idx === scenes.length - 1) {
      const remaining = Math.max(2, Math.round((totalDurationSec - allocated) * 10) / 10);
      return { ...scene, durationSec: remaining };
    }
    const raw = (weights[idx] / totalWeight) * totalDurationSec;
    const dur = Math.max(2.5, Math.round(raw * 10) / 10);
    allocated += dur;
    return { ...scene, durationSec: dur };
  });
}
