import type {
  ChapterItem,
  EpisodeData,
  MotionTemplateId,
  StoryboardScene,
  StudioProject,
} from "@/types/studio";
import { FONT_COMBO_PRESETS, PALETTE_PRESETS } from "@/lib/constants";

interface BuildHtmlOptions {
  project: StudioProject;
  chapter: ChapterItem;
  episode: EpisodeData;
  /** Prefix prepended to asset relativePath, e.g. "/api/projects/xxx/files/" or "./" */
  assetBaseUrl: string;
  /** Optional direct URL map (relativePath -> blob:/data: URL) for browser-only mode */
  assetUrlMap?: Record<string, string>;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function buildFallbackScenes(
  chapter: ChapterItem,
  episode: EpisodeData,
  targetDurationSec: number
): StoryboardScene[] {
  const points =
    chapter.keyPoints.length > 0
      ? chapter.keyPoints
      : chapter.rawText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length >= 8)
          .slice(0, 4);

  const items: Array<{ title: string; headline: string; narration: string }> = [
    {
      title: "들어가며",
      headline: episode.title || chapter.title,
      narration:
        episode.oneLineMessage ||
        chapter.summary ||
        `${chapter.title}의 핵심 내용을 살펴봅니다.`,
    },
    ...points.slice(0, 4).map((p, idx) => ({
      title: `핵심 ${idx + 1}`,
      headline: p.length > 26 ? `${p.slice(0, 24)}…` : p,
      narration: p,
    })),
    {
      title: "마무리",
      headline: episode.oneLineMessage || "오늘 기억할 한 가지",
      narration:
        episode.oneLineMessage ||
        `${chapter.title}의 핵심 원칙을 꼭 기억해 주세요.`,
    },
  ];

  const dur =
    Math.max(4, Math.round((targetDurationSec / items.length) * 10) / 10);
  const layouts: StoryboardScene["layout"][] = [
    "quote-center",
    "split-right",
    "split-left",
    "bullet-card",
    "hero-bottom",
    "quote-center",
  ];

  return items.map((item, idx) => ({
    id: `fallback_${idx + 1}`,
    order: idx + 1,
    title: item.title,
    headline: item.headline,
    narration: item.narration,
    highlightWords: item.headline.split(/\s+/).slice(0, 1),
    imagePrompt: "",
    durationSec: dur,
    transition: "fade-slide",
    layout: layouts[idx % layouts.length],
  }));
}

export function buildMotionGraphicHtml(options: BuildHtmlOptions): string {
  const { project, chapter, episode, assetBaseUrl, assetUrlMap } = options;

  const resolveAssetUrl = (relativePath: string): string => {
    if (assetUrlMap && assetUrlMap[relativePath]) {
      return assetUrlMap[relativePath];
    }
    return `${assetBaseUrl}${relativePath}`;
  };

  // Custom AI HTML mode
  if (episode.htmlMode === "custom" && episode.customHtml.trim()) {
    let html = episode.customHtml.trim();
    if (assetUrlMap) {
      html = html.replace(
        /(["'])\.\/(?:assets\/)?(0[1-6]_[a-z]+\/[^"']+)(["'])/gi,
        (_m, q1, rel, q2) => `${q1}${resolveAssetUrl(rel)}${q2}`
      );
    } else if (assetBaseUrl !== "./") {
      html = html.replace(
        /(["'])\.\/(?:assets\/)?(0[1-6]_[a-z]+\/[^"']+)(["'])/gi,
        `$1${assetBaseUrl}$2$3`
      );
    }
    return html;
  }

  const palette =
    PALETTE_PRESETS.find((p) => p.id === project.style.paletteId) ||
    PALETTE_PRESETS[0];
  const font =
    FONT_COMBO_PRESETS.find((f) => f.id === project.style.fontComboId) ||
    FONT_COMBO_PRESETS[0];

  const voiceAsset = project.assets.find((a) => a.id === episode.voiceAssetId);
  const bgmAsset = project.assets.find((a) => a.id === episode.bgmAssetId);

  const baseScenes =
    episode.scenes.length > 0
      ? episode.scenes
      : buildFallbackScenes(
          chapter,
          episode,
          voiceAsset?.durationSec || project.style.targetDurationSec || 40
        );

  let cursor = 0;
  const timelineScenes = baseScenes.map((scene, idx) => {
    const imgAsset = project.assets.find((a) => a.id === scene.imageAssetId);
    const startSec = Math.round(cursor * 100) / 100;
    const durationSec = Math.max(2, Number(scene.durationSec) || 6);
    cursor += durationSec;
    return {
      index: idx + 1,
      title: scene.title,
      headline: scene.headline,
      narration: scene.narration,
      highlightWords: scene.highlightWords || [],
      imageUrl: imgAsset ? resolveAssetUrl(imgAsset.relativePath) : null,
      layout: scene.layout || "split-right",
      transition: scene.transition || project.style.transition || "fade-slide",
      startSec,
      endSec: Math.round(cursor * 100) / 100,
      durationSec,
    };
  });

  const totalDurationSec = Math.max(
    4,
    Math.round(Math.max(cursor, voiceAsset?.durationSec || 0) * 100) / 100
  );

  if (
    timelineScenes.length > 0 &&
    totalDurationSec > timelineScenes[timelineScenes.length - 1].endSec
  ) {
    const last = timelineScenes[timelineScenes.length - 1];
    last.endSec = totalDurationSec;
    last.durationSec = Math.round((last.endSec - last.startSec) * 100) / 100;
  }

  const isPortrait = project.style.aspectRatio === "9:16";
  const stageW = isPortrait ? 1080 : 1920;
  const stageH = isPortrait ? 1920 : 1080;
  const template: MotionTemplateId = episode.motionTemplate || "editorial";

  const schoolBadge = [
    project.style.schoolName,
    project.style.schoolYear ? `${project.style.schoolYear}` : "",
    project.style.semester,
  ]
    .filter(Boolean)
    .join(" · ");

  const payload = {
    template,
    title: episode.title || chapter.title,
    chapterMeta: `${chapter.startPage}~${chapter.endPage}쪽`,
    audience: project.style.audience,
    protagonist: project.style.protagonist,
    schoolBadge,
    oneLineMessage: episode.oneLineMessage,
    aspectRatio: project.style.aspectRatio,
    stageW,
    stageH,
    textEntrance: project.style.textEntrance,
    emphasis: project.style.emphasis,
    totalDurationSec,
    voiceUrl: voiceAsset ? resolveAssetUrl(voiceAsset.relativePath) : null,
    bgmUrl: bgmAsset ? resolveAssetUrl(bgmAsset.relativePath) : null,
    bgmVolume: episode.bgmVolume ?? 0.16,
    scenes: timelineScenes,
  };

  // Load expressive Korean display fonts for Notebook / Board themes
  const extraFontsHref =
    template === "notebook"
      ? "https://fonts.googleapis.com/css2?family=Gowun+Dodum&family=Jua&display=swap"
      : template === "board"
      ? "https://fonts.googleapis.com/css2?family=Bagel+Fat+One&family=Gowun+Dodum&family=Jua&display=swap"
      : font.googleFontsHref;

  const headingFont =
    template === "notebook"
      ? "'Jua', 'Noto Sans KR', sans-serif"
      : template === "board"
      ? "'Bagel Fat One', 'Jua', 'Noto Sans KR', sans-serif"
      : font.headingFamily;

  const bodyFont =
    template === "notebook" || template === "board"
      ? "'Gowun Dodum', 'Noto Sans KR', sans-serif"
      : font.bodyFamily;

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(payload.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${extraFontsHref}" rel="stylesheet" />
  <style>
    :root {
      --bg: ${palette.bg};
      --surface: ${palette.surface};
      --text: ${palette.text};
      --muted: ${palette.muted};
      --accent: ${palette.accent};
      --accent-soft: ${palette.accentSoft};
      --font-heading: ${headingFont};
      --font-body: ${bodyFont};
      --stage-w: ${stageW}px;
      --stage-h: ${stageH}px;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0b0f17;
      font-family: var(--font-body);
      color: var(--text);
      user-select: none;
    }

    .viewport {
      position: relative;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      background: #0b0f17;
    }

    .stage {
      position: absolute;
      left: 50%;
      top: 50%;
      width: var(--stage-w);
      min-width: var(--stage-w);
      height: var(--stage-h);
      min-height: var(--stage-h);
      background: var(--bg);
      overflow: hidden;
      transform-origin: center center;
      transform: translate(-50%, -50%) scale(1);
      box-shadow: 0 30px 90px rgba(0, 0, 0, 0.45);
    }

    /* ======================== THEME: EDITORIAL ======================== */
    .ambient-orb {
      position: absolute;
      border-radius: 9999px;
      pointer-events: none;
      filter: blur(4px);
      opacity: 0.45;
    }
    .orb-1 {
      width: 560px; height: 560px; right: -140px; top: -160px;
      background: radial-gradient(circle, var(--accent-soft) 0%, transparent 72%);
    }
    .orb-2 {
      width: 480px; height: 480px; left: -140px; bottom: -140px;
      background: radial-gradient(circle, var(--accent-soft) 0%, transparent 70%);
    }
    .grid-overlay {
      position: absolute; inset: 0; pointer-events: none; opacity: 0.06;
      background-image:
        linear-gradient(to right, var(--text) 1px, transparent 1px),
        linear-gradient(to bottom, var(--text) 1px, transparent 1px);
      background-size: 64px 64px;
    }

    .stage-header {
      position: absolute;
      top: 38px; left: 68px; right: 68px;
      display: flex; align-items: center; justify-content: space-between;
      gap: 24px; z-index: 20; font-size: 22px; font-weight: 700; color: var(--muted);
    }
    .badge-pill {
      display: inline-flex; align-items: center; gap: 12px; max-width: 56%;
      padding: 10px 24px; border-radius: 999px; background: var(--surface);
      border: 2px solid color-mix(in srgb, var(--text) 10%, transparent);
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06); color: var(--text);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .badge-pill span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .badge-dot { width: 12px; height: 12px; flex-shrink: 0; border-radius: 999px; background: var(--accent); }

    .scene-container {
      position: absolute; top: 126px; left: 68px; right: 68px; bottom: 186px;
      display: flex; align-items: center; justify-content: center; z-index: 10; overflow: hidden;
    }
    .scene-card {
      width: 100%; height: 100%; display: grid;
      gap: ${isPortrait ? "36px" : "52px"}; align-items: center; overflow: hidden;
    }
    .layout-split-right {
      grid-template-columns: ${isPortrait ? "1fr" : "1.06fr 0.94fr"};
      grid-template-rows: ${isPortrait ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)"};
    }
    .layout-split-left {
      grid-template-columns: ${isPortrait ? "1fr" : "0.94fr 1.06fr"};
      grid-template-rows: ${isPortrait ? "minmax(0, 1fr) auto" : "minmax(0, 1fr)"};
    }
    .layout-hero-bottom {
      grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) auto; gap: 28px;
    }
    .layout-quote-center {
      grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr);
      text-align: center; justify-items: center;
    }
    .layout-bullet-card {
      grid-template-columns: ${isPortrait ? "1fr" : "1fr 0.9fr"};
      grid-template-rows: ${isPortrait ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)"};
    }

    .text-col { display: flex; flex-direction: column; gap: 22px; justify-content: center; min-width: 0; min-height: 0; }
    .layout-hero-bottom .text-col { align-items: center; text-align: center; gap: 14px; }
    .layout-quote-center .text-col { align-items: center; max-width: 1320px; }

    .scene-kicker {
      display: inline-flex; align-items: center; gap: 10px; width: fit-content;
      padding: 8px 20px; border-radius: 999px; background: var(--accent-soft);
      color: var(--accent); font-size: 24px; font-weight: 800; white-space: nowrap;
    }
    .scene-headline {
      font-family: var(--font-heading); font-size: ${isPortrait ? "68px" : "74px"};
      line-height: 1.24; font-weight: 900; letter-spacing: -0.025em;
      color: var(--text); word-break: keep-all;
    }
    .layout-hero-bottom .scene-headline { font-size: ${isPortrait ? "62px" : "60px"}; }
    .layout-quote-center .scene-headline { font-size: ${isPortrait ? "76px" : "86px"}; }

    .hl-word { position: relative; display: inline-block; padding: 0 10px; border-radius: 14px; }
    .hl-highlighter {
      background: linear-gradient(180deg, transparent 42%, color-mix(in srgb, var(--accent) 32%, transparent) 42%);
      color: var(--accent);
    }
    .hl-scale-pop { color: var(--accent); font-size: 1.12em; }
    .hl-underline { color: var(--text); box-shadow: inset 0 -14px 0 color-mix(in srgb, var(--accent) 42%, transparent); }
    .hl-stamp { background: var(--accent); color: #fff; padding: 2px 18px; }

    .scene-subcard {
      background: var(--surface);
      border: 2px solid color-mix(in srgb, var(--text) 10%, transparent);
      border-left: 10px solid var(--accent); border-radius: 24px; padding: 26px 32px;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08); font-size: 30px; line-height: 1.5;
      color: var(--muted); font-weight: 600; word-break: keep-all;
    }
    .visual-col {
      position: relative; width: 100%; height: 100%; min-height: 0; max-height: 100%;
      border-radius: 32px; overflow: hidden; background: var(--surface);
      border: 3px solid color-mix(in srgb, var(--text) 10%, transparent);
      box-shadow: 0 24px 54px rgba(15, 23, 42, 0.12);
      display: flex; align-items: center; justify-content: center;
    }
    .visual-img { width: 100%; height: 100%; object-fit: contain; background: var(--surface); will-change: transform; }
    .fallback-art {
      width: 100%; height: 100%; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 20px; padding: 40px;
      background: linear-gradient(135deg, var(--surface) 0%, var(--accent-soft) 100%); text-align: center;
    }
    .fallback-num { font-family: var(--font-heading); font-size: 150px; font-weight: 900; line-height: 1; color: var(--accent); opacity: 0.88; }
    .fallback-label { font-size: 30px; font-weight: 700; color: var(--text); padding: 10px 26px; border-radius: 999px; background: var(--surface); }

    /* ======================== THEME: NOTEBOOK (CHOCO STYLE) ======================== */
    .stage.theme-notebook {
      background: radial-gradient(ellipse at 50% 45%, #3a98a6 0%, #2c7f8d 55%, #226a77 100%);
    }
    .nb-book {
      position: absolute;
      left: ${isPortrait ? "40px" : "110px"};
      top: ${isPortrait ? "120px" : "76px"};
      width: ${isPortrait ? "1000px" : "1700px"};
      height: ${isPortrait ? "1520px" : "860px"};
      background: #9c3f2e;
      border-radius: 36px;
      padding: 20px;
      box-shadow: 0 36px 80px rgba(0, 0, 0, 0.42), inset 0 0 0 6px #7f3022;
      perspective: 2600px;
      display: grid;
      grid-template-columns: ${isPortrait ? "1fr" : "1fr 1fr"};
      grid-template-rows: ${isPortrait ? "1fr 1fr" : "1fr"};
      gap: 0;
    }
    .nb-page {
      position: relative;
      background-color: #fffaf0;
      background-image: repeating-linear-gradient(to bottom, transparent 0, transparent 66px, #e3edf5 66px, #e3edf5 68px);
      overflow: hidden;
      padding: 46px 56px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .nb-page-L {
      border-radius: ${isPortrait ? "24px 24px 0 0" : "24px 0 0 24px"};
      box-shadow: ${isPortrait ? "inset 0 -22px 30px rgba(70,40,20,0.08)" : "inset -28px 0 34px rgba(70,40,20,0.10)"};
    }
    .nb-page-R {
      border-radius: ${isPortrait ? "0 0 24px 24px" : "0 24px 24px 0"};
      box-shadow: ${isPortrait ? "inset 0 22px 30px rgba(70,40,20,0.08)" : "inset 28px 0 34px rgba(70,40,20,0.10)"};
      transform-origin: left center;
    }
    .nb-rings {
      position: absolute;
      ${isPortrait
        ? "left: 60px; right: 60px; top: 50%; transform: translateY(-50%); flex-direction: row;"
        : "top: 56px; bottom: 56px; left: 50%; transform: translateX(-50%); flex-direction: column;"}
      display: flex;
      justify-content: space-between;
      z-index: 25;
      pointer-events: none;
    }
    .nb-rings i {
      display: block;
      width: ${isPortrait ? "20px" : "46px"};
      height: ${isPortrait ? "46px" : "20px"};
      border: 6px solid #4a4a52;
      border-radius: 12px;
      background: linear-gradient(180deg, #e2e8f0, #94a3b8);
      box-shadow: 0 4px 8px rgba(0, 0, 0, 0.28);
    }
    .nb-top-row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
    }
    .nb-tag {
      display: inline-block; padding: 8px 18px; border-radius: 999px;
      background: #fef3c7; border: 3px solid #9c3f2e; color: #7f3022;
      font-family: var(--font-heading); font-size: 24px;
    }
    .nb-cells { display: flex; gap: 8px; align-items: center; }
    .nb-cell-dot {
      width: 24px; height: 24px; border-radius: 7px; border: 3px solid #9c3f2e; background: #fff;
    }
    .nb-cell-dot.on { background: #e0482f; }
    .nb-char-rig {
      flex: 1; display: flex; align-items: center; justify-content: center;
      min-height: 0; padding: 18px 0;
    }
    .rig-sq { transform-origin: 50% 95%; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
    .rig-bob { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
    .nb-art-img {
      max-width: 92%; max-height: 100%; object-fit: contain; border-radius: 22px;
      filter: drop-shadow(0 16px 0 rgba(70, 40, 20, 0.14));
      background: #fff; padding: 10px; border: 4px solid #e7d7bf;
    }
    .nb-stamp {
      display: inline-block; width: fit-content;
      border: 7px solid #d0412c; color: #d0412c; border-radius: 16px;
      padding: 6px 22px; font-family: var(--font-heading); font-size: 34px;
      transform: rotate(-4deg); background: rgba(255, 250, 240, 0.9);
    }
    .nb-headline-wrap { position: relative; margin: 18px 0; }
    .nb-headline {
      font-family: var(--font-heading); font-size: ${isPortrait ? "64px" : "76px"};
      line-height: 1.28; color: #1f2937; word-break: keep-all;
    }
    .nb-key {
      position: relative; display: inline-block; color: #c8402c; padding: 0 8px;
    }
    .nb-loop-svg {
      position: absolute; left: -14px; top: -12px; width: calc(100% + 28px); height: calc(100% + 24px);
      pointer-events: none; overflow: visible;
    }
    .nb-narration {
      font-size: 32px; line-height: 1.55; color: #374151; font-weight: 600;
      background: rgba(255, 255, 255, 0.72); border-radius: 18px; padding: 18px 24px;
      border-left: 8px solid #d0412c; word-break: keep-all;
    }

    /* ======================== THEME: BOARD (DOLPHIN STYLE) ======================== */
    .stage.theme-board {
      background: #CFE3FA;
    }
    .bd-camera-frame {
      position: absolute; inset: 0; overflow: hidden;
    }
    .bd-world {
      position: absolute; left: 0; top: 0;
      transform-origin: 0 0;
      will-change: transform;
    }
    .bd-board-bg {
      position: relative;
      background: #FFF4DC;
      border: 22px solid #13284A;
      border-radius: 110px;
      padding: 90px;
      box-shadow: 0 36px 0 rgba(19, 40, 74, 0.16);
      display: grid;
      gap: 90px;
    }
    .bd-card {
      position: relative;
      width: ${stageW}px;
      height: ${stageH}px;
      background: #ffffff;
      border: 14px solid #13284A;
      border-radius: 64px;
      padding: 58px 72px 150px 72px;
      box-shadow: 0 22px 0 rgba(19, 40, 74, 0.14);
      display: grid;
      grid-template-columns: ${isPortrait ? "1fr" : "1.08fr 0.92fr"};
      grid-template-rows: ${isPortrait ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)"};
      gap: 48px;
      align-items: center;
      overflow: hidden;
    }
    .bd-badge {
      display: inline-flex; align-items: center; gap: 12px; width: fit-content;
      background: #F9C933; color: #13284A; border: 6px solid #13284A;
      border-radius: 999px; padding: 10px 28px;
      font-family: var(--font-heading); font-size: 32px;
      box-shadow: 0 8px 0 #13284A;
    }
    .bd-headline {
      font-family: var(--font-heading); font-size: ${isPortrait ? "72px" : "80px"};
      line-height: 1.24; color: #13284A; word-break: keep-all; margin-top: 22px;
    }
    .bd-key {
      color: #2563C9;
      background: linear-gradient(180deg, transparent 54%, #F9C933 54%);
      padding: 0 8px; border-radius: 10px;
    }
    .bd-sub {
      margin-top: 22px; font-size: 32px; line-height: 1.5; color: #334155; font-weight: 700;
      background: #F1F7FE; border: 4px solid #13284A; border-radius: 26px; padding: 22px 28px;
      word-break: keep-all;
    }
    .bd-art-wrap {
      width: 100%; height: 100%; min-height: 0;
      display: flex; align-items: center; justify-content: center;
      background: #EFF6FF; border: 8px solid #13284A; border-radius: 46px; padding: 22px;
      overflow: hidden;
    }
    .bd-art-img {
      max-width: 100%; max-height: 100%; object-fit: contain;
      filter: drop-shadow(0 16px 0 rgba(19, 40, 74, 0.16));
      border-radius: 24px;
    }

    /* Iris Circle Wipe + Giant Punch Beat Overlay (#fill) */
    .iris-fill {
      position: absolute; inset: 0; z-index: 35;
      background: #F9C933;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 80px; text-align: center;
      pointer-events: none;
      clip-path: circle(0px at 50% 50%);
    }
    .iris-kicker {
      font-family: var(--font-heading); font-size: 46px; color: #13284A;
      background: #ffffff; border: 6px solid #13284A; border-radius: 999px;
      padding: 10px 34px; margin-bottom: 26px;
    }
    .iris-big {
      font-family: var(--font-heading); font-size: ${isPortrait ? "130px" : "178px"};
      line-height: 1.15; color: #2563C9;
      -webkit-text-stroke: 12px #13284A; paint-order: stroke fill;
      word-break: keep-all;
      filter: drop-shadow(0 14px 0 rgba(19, 40, 74, 0.22));
    }

    /* ======================== COMMON FOOTER & CONTROLS ======================== */
    .stage-footer {
      position: absolute; left: 68px; right: 68px; bottom: 32px; z-index: 40;
      display: flex; flex-direction: column; gap: 12px;
    }
    .caption-bar {
      background: rgba(19, 40, 74, 0.90); color: #ffffff; border-radius: 20px;
      padding: 15px 30px; font-size: ${isPortrait ? "30px" : "28px"};
      line-height: 1.4; font-weight: 600; text-align: center; word-break: keep-all;
      box-shadow: 0 12px 26px rgba(0, 0, 0, 0.24);
    }
    .stage-progress-track {
      width: 100%; height: 10px; border-radius: 999px;
      background: rgba(15, 23, 42, 0.16); overflow: hidden;
    }
    .stage-progress-fill { height: 100%; width: 0%; background: var(--accent); border-radius: 999px; }

    .controls-overlay {
      position: fixed; left: 50%; bottom: 10px; transform: translateX(-50%); z-index: 50;
      display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px;
      background: rgba(15, 23, 42, 0.86); backdrop-filter: blur(10px);
      color: #f8fafc; font-size: 12px; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);
      width: min(460px, calc(100vw - 16px)); opacity: 0.92;
    }
    .ctrl-btn {
      border: none; background: rgba(255, 255, 255, 0.16); color: #fff; border-radius: 999px;
      padding: 5px 11px; font-size: 11px; font-weight: 700; cursor: pointer;
      white-space: nowrap; flex-shrink: 0;
    }
    .ctrl-btn:hover { background: rgba(255, 255, 255, 0.28); }
    .ctrl-range { flex: 1; min-width: 48px; accent-color: var(--accent); cursor: pointer; }
    .ctrl-time { font-variant-numeric: tabular-nums; font-size: 11px; color: #cbd5e1; white-space: nowrap; flex-shrink: 0; }

    .start-gate {
      position: fixed; inset: 0; z-index: 60; background: rgba(15, 23, 42, 0.72);
      backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; padding: 20px;
    }
    .start-card {
      max-width: 440px; width: 100%; background: #ffffff; color: #0f172a;
      border-radius: 24px; padding: 28px; text-align: center; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
    }
    .start-card h2 { font-size: 20px; font-weight: 800; margin-bottom: 8px; }
    .start-card p { font-size: 13px; color: #475569; margin-bottom: 20px; line-height: 1.5; }
    .start-btn {
      width: 100%; border: none; border-radius: 14px; padding: 14px 20px;
      background: var(--accent); color: #fff; font-size: 15px; font-weight: 800; cursor: pointer;
    }

    body.render-mode .controls-overlay,
    body.render-mode .start-gate { display: none !important; }
  </style>
</head>
<body>
  <div class="viewport">
    <div id="stage" class="stage theme-${template}">
      ${
        template === "editorial"
          ? `
      <div class="ambient-orb orb-1"></div>
      <div class="ambient-orb orb-2"></div>
      <div class="grid-overlay"></div>
      <div class="stage-header">
        <div class="badge-pill"><span class="badge-dot"></span><span>${escapeHtml(payload.title)}</span></div>
        <div class="badge-pill"><span>${escapeHtml(
          [payload.audience, payload.schoolBadge, payload.chapterMeta].filter(Boolean).join(" · ")
        )}</span></div>
      </div>
      <div id="scene-mount" class="scene-container"></div>`
          : template === "notebook"
          ? `
      <div id="nb-book" class="nb-book">
        <div id="nb-left" class="nb-page nb-page-L"></div>
        <div id="nb-right" class="nb-page nb-page-R"></div>
        <div class="nb-rings">${"<i></i>".repeat(11)}</div>
      </div>`
          : `
      <div class="bd-camera-frame">
        <div id="bd-world" class="bd-world">
          <div id="bd-board" class="bd-board-bg"></div>
        </div>
      </div>
      <div id="iris-fill" class="iris-fill">
        <div id="iris-kicker" class="iris-kicker"></div>
        <div id="iris-big" class="iris-big"></div>
      </div>`
      }

      <div class="stage-footer">
        <div id="caption-bar" class="caption-bar"></div>
        <div class="stage-progress-track">
          <div id="stage-progress" class="stage-progress-fill"></div>
        </div>
      </div>
    </div>
  </div>

  <div id="start-gate" class="start-gate">
    <div class="start-card">
      <h2>${escapeHtml(payload.title)}</h2>
      <p>${escapeHtml(
        payload.oneLineMessage || "소리를 켜고 모션 그래픽 영상을 감상하세요."
      )}</p>
      <button id="btn-start" class="start-btn" type="button">▶ 소리 켜고 재생하기</button>
    </div>
  </div>

  <div class="controls-overlay">
    <button id="btn-play" class="ctrl-btn" type="button">▶ 재생</button>
    <button id="btn-restart" class="ctrl-btn" type="button">↺ 처음</button>
    <input id="ctrl-seek" class="ctrl-range" type="range" min="0" max="${totalDurationSec}" step="0.05" value="0" />
    <span id="ctrl-time" class="ctrl-time">0:00 / 0:00</span>
  </div>

  ${
    payload.voiceUrl
      ? `<audio id="audio-voice" preload="auto" src="${escapeHtml(payload.voiceUrl)}"></audio>`
      : ""
  }
  ${
    payload.bgmUrl
      ? `<audio id="audio-bgm" preload="auto" loop src="${escapeHtml(payload.bgmUrl)}"></audio>`
      : ""
  }

  <script>
    const DATA = ${safeJsonForScript(payload)};
    const params = new URLSearchParams(window.location.search);
    if (params.get("render") === "1") {
      document.body.classList.add("render-mode");
    }

    const stageEl = document.getElementById("stage");
    const captionEl = document.getElementById("caption-bar");
    const progressEl = document.getElementById("stage-progress");
    const startGate = document.getElementById("start-gate");
    const btnStart = document.getElementById("btn-start");
    const btnPlay = document.getElementById("btn-play");
    const btnRestart = document.getElementById("btn-restart");
    const seekInput = document.getElementById("ctrl-seek");
    const timeLabel = document.getElementById("ctrl-time");
    const voiceEl = document.getElementById("audio-voice");
    const bgmEl = document.getElementById("audio-bgm");

    function fitStage() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scale = Math.min(vw / DATA.stageW, vh / DATA.stageH);
      stageEl.style.transform = "translate(-50%, -50%) scale(" + scale.toFixed(6) + ")";
    }
    window.addEventListener("resize", fitStage);
    fitStage();

    function fmtTime(sec) {
      const s = Math.max(0, Math.floor(sec));
      return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    }
    function esc(str) {
      return String(str || "")
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
    function easeOutCubic(x) {
      const c = Math.max(0, Math.min(1, x));
      return 1 - Math.pow(1 - c, 3);
    }
    function easeOutBack(x) {
      const c = Math.max(0, Math.min(1, x));
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
    }

    // ===================== BOARD INITIALIZATION =====================
    const bdCols = DATA.scenes.length <= 4 ? 2 : 3;
    const bdGap = 90;
    const bdPad = 90;
    const bdWorld = document.getElementById("bd-world");
    const bdBoard = document.getElementById("bd-board");
    const irisFill = document.getElementById("iris-fill");
    const irisKicker = document.getElementById("iris-kicker");
    const irisBig = document.getElementById("iris-big");

    if (DATA.template === "board" && bdBoard) {
      bdBoard.style.gridTemplateColumns = "repeat(" + bdCols + ", " + DATA.stageW + "px)";
      bdBoard.innerHTML = DATA.scenes.map((scene, idx) => {
        let hl = esc(scene.headline);
        for (const w of scene.highlightWords || []) {
          if (!w) continue;
          hl = hl.split(esc(w)).join('<span class="bd-key">' + esc(w) + "</span>");
        }
        return (
          '<div class="bd-card" id="bd-card-' + idx + '">' +
            '<div>' +
              '<div class="bd-badge">가이드 ' + scene.index + ' · ' + esc(scene.title) + '</div>' +
              '<h2 class="bd-headline">' + hl + '</h2>' +
              '<div class="bd-sub">' + esc(scene.narration) + '</div>' +
            '</div>' +
            '<div class="bd-art-wrap">' +
              '<div class="rig-sq" id="bd-sq-' + idx + '"><div class="rig-bob" id="bd-bob-' + idx + '">' +
                (scene.imageUrl
                  ? '<img class="bd-art-img" src="' + esc(scene.imageUrl) + '" alt="" />'
                  : '<div class="fallback-art"><div class="fallback-num">' + String(scene.index).padStart(2, "0") + '</div><div class="fallback-label">' + esc(DATA.protagonist || scene.title) + '</div></div>') +
              '</div></div>' +
            '</div>' +
          '</div>'
        );
      }).join("");
    }

    let renderedSceneIdx = -1;
    let currentTime = 0;
    let isPlaying = false;
    let lastRafMs = 0;

    function highlightEditorial(text, words, emphasisType, show) {
      let html = esc(text);
      for (const rawW of words || []) {
        const w = String(rawW || "").trim();
        if (!w) continue;
        const cls = show ? "hl-word hl-" + emphasisType : "hl-word";
        html = html.split(esc(w)).join('<span class="' + cls + '">' + esc(w) + "</span>");
      }
      return html;
    }

    function mountEditorialScene(scene) {
      const sceneMount = document.getElementById("scene-mount");
      const hasVisual = scene.layout !== "quote-center";
      const visualFirst = scene.layout === "split-left" || scene.layout === "hero-bottom";
      const textHtml =
        '<div class="text-col" id="anim-text">' +
          '<div class="scene-kicker"><span>SCENE ' + String(scene.index).padStart(2, "0") + '</span><span>·</span><span>' + esc(scene.title) + '</span></div>' +
          '<h1 class="scene-headline" id="anim-headline"></h1>' +
          (scene.layout === "bullet-card" || !scene.imageUrl
            ? '<div class="scene-subcard">' + esc(scene.narration) + '</div>' : '') +
        '</div>';
      const visualHtml = hasVisual
        ? '<div class="visual-col" id="anim-visual">' +
            (scene.imageUrl
              ? '<img class="visual-img" id="anim-img" src="' + esc(scene.imageUrl) + '" alt="" />'
              : '<div class="fallback-art"><div class="fallback-num">' + String(scene.index).padStart(2, "0") + '</div><div class="fallback-label">' + esc(DATA.protagonist || scene.title) + '</div></div>') +
          '</div>' : '';
      sceneMount.innerHTML = '<div class="scene-card layout-' + scene.layout + '" id="scene-card">' + (visualFirst ? visualHtml + textHtml : textHtml + visualHtml) + '</div>';
    }

    function mountNotebookScene(scene, safeIdx) {
      const leftEl = document.getElementById("nb-left");
      const rightEl = document.getElementById("nb-right");
      const dots = DATA.scenes.map((_, i) => '<span class="nb-cell-dot ' + (i <= safeIdx ? "on" : "") + '"></span>').join("");
      const metaLabel = [DATA.schoolBadge, DATA.chapterMeta].filter(Boolean).join(" · ");

      leftEl.innerHTML =
        '<div class="nb-top-row">' +
          '<span class="nb-tag">' + esc(metaLabel || DATA.title) + '</span>' +
          '<div class="nb-cells">' + dots + '</div>' +
        '</div>' +
        '<div class="nb-char-rig"><div class="rig-sq" id="nb-sq"><div class="rig-bob" id="nb-bob">' +
          (scene.imageUrl
            ? '<img class="nb-art-img" src="' + esc(scene.imageUrl) + '" alt="" />'
            : '<div class="fallback-art" style="border-radius:24px;"><div class="fallback-num">' + String(scene.index).padStart(2, "0") + '</div><div class="fallback-label">' + esc(DATA.protagonist || scene.title) + '</div></div>') +
        '</div></div></div>' +
        '<div style="font-size:24px;font-weight:700;color:#7f3022;text-align:center;">' + esc(DATA.title) + '</div>';

      // Build headline with animated hand-drawn SVG red loop around first highlight word
      let hlHtml = esc(scene.headline);
      const firstKey = (scene.highlightWords && scene.highlightWords[0]) || "";
      if (firstKey && hlHtml.includes(esc(firstKey))) {
        const svgLoop =
          '<svg class="nb-loop-svg" viewBox="0 0 220 90" preserveAspectRatio="none">' +
            '<path id="nb-loop-path" d="M 18 46 C 12 16, 95 6, 178 14 C 214 22, 214 68, 174 78 C 100 88, 14 78, 16 44" ' +
            'fill="none" stroke="#e0482f" stroke-width="7" stroke-linecap="round" stroke-dasharray="600" stroke-dashoffset="600" />' +
          '</svg>';
        hlHtml = hlHtml.replace(esc(firstKey), '<span class="nb-key">' + esc(firstKey) + svgLoop + '</span>');
      }

      rightEl.innerHTML =
        '<div class="nb-stamp" id="nb-stamp">#' + scene.index + ' ' + esc(scene.title) + '</div>' +
        '<div class="nb-headline-wrap"><h1 class="nb-headline" id="nb-headline">' + hlHtml + '</h1></div>' +
        '<div class="nb-narration" id="nb-nar">' + esc(scene.narration) + '</div>';
    }

    function renderAtTime(t) {
      currentTime = Math.max(0, Math.min(DATA.totalDurationSec, t));
      const sceneIdx = DATA.scenes.findIndex((s, i) =>
        currentTime >= s.startSec && (currentTime < s.endSec || i === DATA.scenes.length - 1)
      );
      const safeIdx = sceneIdx >= 0 ? sceneIdx : 0;
      const scene = DATA.scenes[safeIdx];
      const localT = Math.max(0, currentTime - scene.startSec);
      const localProgress = Math.min(1, localT / Math.max(0.1, scene.durationSec));

      if (DATA.template === "notebook") {
        if (renderedSceneIdx !== safeIdx) {
          renderedSceneIdx = safeIdx;
          mountNotebookScene(scene, safeIdx);
        }
        // Page flip on right page + 3-layer character squash/bob + SVG loop draw
        const rightEl = document.getElementById("nb-right");
        const sqEl = document.getElementById("nb-sq");
        const bobEl = document.getElementById("nb-bob");
        const stampEl = document.getElementById("nb-stamp");
        const loopPath = document.getElementById("nb-loop-path");

        const flipP = easeOutCubic(localT / 0.55);
        if (rightEl) {
          const rotY = (1 - flipP) * -42;
          rightEl.style.transform = "rotateY(" + rotY.toFixed(2) + "deg)";
          rightEl.style.opacity = String(0.35 + 0.65 * flipP);
        }
        if (sqEl) {
          const landP = easeOutBack(Math.min(1, localT / 0.5));
          const sx = 1 + (1 - Math.min(1, localT / 0.45)) * 0.12;
          const sy = 0.86 + 0.14 * landP;
          sqEl.style.transform = "scale(" + sx.toFixed(3) + ", " + sy.toFixed(3) + ")";
        }
        if (bobEl) {
          const bobY = Math.sin(currentTime * 3.2) * 10;
          bobEl.style.transform = "translate3d(0, " + bobY.toFixed(1) + "px, 0)";
        }
        if (stampEl) {
          const sp = easeOutBack(Math.max(0, (localT - 0.18) / 0.35));
          stampEl.style.opacity = String(Math.min(1, sp));
          stampEl.style.transform = "rotate(-4deg) scale(" + (1.4 - 0.4 * sp).toFixed(3) + ")";
        }
        if (loopPath) {
          const drawP = easeOutCubic(Math.max(0, (localT - 0.55) / 0.65));
          loopPath.setAttribute("stroke-dashoffset", String((1 - drawP) * 600));
        }
      } else if (DATA.template === "board") {
        // 2D Virtual Camera pan & zoom across board
        const prevIdx = Math.max(0, safeIdx - 1);
        const col = safeIdx % bdCols;
        const row = Math.floor(safeIdx / bdCols);
        const pCol = prevIdx % bdCols;
        const pRow = Math.floor(prevIdx / bdCols);

        const targetX = bdPad + col * (DATA.stageW + bdGap);
        const targetY = bdPad + row * (DATA.stageH + bdGap);
        const prevX = bdPad + pCol * (DATA.stageW + bdGap);
        const prevY = bdPad + pRow * (DATA.stageH + bdGap);

        const moveP = safeIdx === 0 ? easeOutCubic(localT / 0.9) : easeOutCubic(localT / 0.75);
        const startScale = safeIdx === 0 ? 0.52 : 0.88;
        const camScale = safeIdx === 0
          ? startScale + (1 - startScale) * moveP
          : 1 - Math.sin(moveP * Math.PI) * 0.14;
        const camX = prevX + (targetX - prevX) * moveP;
        const camY = prevY + (targetY - prevY) * moveP;

        if (bdWorld) {
          const cx = -(camX - (DATA.stageW * (1 - camScale)) / (2 * camScale)) * camScale;
          const cy = -(camY - (DATA.stageH * (1 - camScale)) / (2 * camScale)) * camScale;
          bdWorld.style.transform = "translate(" + cx.toFixed(1) + "px, " + cy.toFixed(1) + "px) scale(" + camScale.toFixed(4) + ")";
        }

        // Character bounce rig on active card
        const bobEl = document.getElementById("bd-bob-" + safeIdx);
        const sqEl = document.getElementById("bd-sq-" + safeIdx);
        if (bobEl) {
          bobEl.style.transform = "translate3d(0, " + (Math.sin(currentTime * 3.4) * 11).toFixed(1) + "px, 0)";
        }
        if (sqEl) {
          const sp = easeOutBack(Math.min(1, localT / 0.6));
          sqEl.style.transform = "scale(" + (0.9 + 0.1 * sp).toFixed(3) + ")";
        }

        // Iris circle wipe punch beat at start of scene (after scene 0)
        if (irisFill) {
          if (safeIdx > 0 && localT < 1.15) {
            const punchWord = (scene.highlightWords && scene.highlightWords[0]) || scene.title;
            irisKicker.textContent = "STEP " + scene.index;
            irisBig.textContent = punchWord;
            let radius = 0;
            if (localT < 0.35) {
              radius = easeOutCubic(localT / 0.35) * 2300;
            } else if (localT < 0.85) {
              radius = 2300;
            } else {
              radius = (1 - easeOutCubic((localT - 0.85) / 0.3)) * 2300;
            }
            irisFill.style.clipPath = "circle(" + radius.toFixed(0) + "px at 50% 50%)";
          } else {
            irisFill.style.clipPath = "circle(0px at 50% 50%)";
          }
        }
      } else {
        // Editorial theme
        if (renderedSceneIdx !== safeIdx) {
          renderedSceneIdx = safeIdx;
          mountEditorialScene(scene);
        }
        const enterP = easeOutCubic(localT / 0.55);
        const exitP = scene.durationSec - localT < 0.35 && safeIdx < DATA.scenes.length - 1
          ? Math.max(0, (scene.durationSec - localT) / 0.35) : 1;
        const cardEl = document.getElementById("scene-card");
        const headlineEl = document.getElementById("anim-headline");
        const imgEl = document.getElementById("anim-img");
        const textCol = document.getElementById("anim-text");
        const visualCol = document.getElementById("anim-visual");

        if (cardEl) {
          cardEl.style.opacity = String(Math.min(enterP, exitP));
          cardEl.style.transform = "translateY(" + ((1 - enterP) * 30).toFixed(1) + "px)";
        }
        if (textCol) {
          const textP = easeOutCubic((localT - 0.08) / 0.5);
          textCol.style.opacity = String(textP);
        }
        if (headlineEl) {
          const showEmphasis = localT >= 0.45;
          const display = DATA.textEntrance === "typewriter"
            ? scene.headline.slice(0, Math.max(1, Math.floor(scene.headline.length * Math.min(1, localT / 1.1))))
            : scene.headline;
          headlineEl.innerHTML = highlightEditorial(display, scene.highlightWords, DATA.emphasis, showEmphasis);
        }
        if (visualCol) {
          visualCol.style.opacity = String(easeOutCubic((localT - 0.14) / 0.6));
        }
        if (imgEl) {
          const kbScale = 1.0 + 0.06 * localProgress;
          imgEl.style.transform = "scale(" + kbScale.toFixed(4) + ")";
        }
      }

      // Caption synced to narration chunks
      if (captionEl) {
        const nar = scene.narration || scene.headline;
        const sentences = nar.split(/(?<=[.!?다요])\s+/).filter(Boolean);
        const capIdx = Math.min(sentences.length - 1, Math.floor(localProgress * sentences.length));
        captionEl.textContent = sentences[capIdx] || nar;
      }

      const pct = (currentTime / Math.max(0.1, DATA.totalDurationSec)) * 100;
      progressEl.style.width = pct.toFixed(2) + "%";
      seekInput.value = String(currentTime);
      timeLabel.textContent = fmtTime(currentTime) + " / " + fmtTime(DATA.totalDurationSec);

      if (bgmEl && isPlaying) {
        const remain = DATA.totalDurationSec - currentTime;
        const fade = remain < 2 ? Math.max(0, remain / 2) : 1;
        bgmEl.volume = Math.max(0, Math.min(1, DATA.bgmVolume * fade));
      }
    }

    function syncAudioToTime(t, shouldPlay) {
      if (voiceEl) {
        if (Math.abs((voiceEl.currentTime || 0) - t) > 0.25) {
          voiceEl.currentTime = Math.min(t, voiceEl.duration || t);
        }
        if (shouldPlay) voiceEl.play().catch(() => {});
        else voiceEl.pause();
      }
      if (bgmEl) {
        bgmEl.volume = DATA.bgmVolume;
        if (Math.abs((bgmEl.currentTime || 0) - (t % (bgmEl.duration || 999))) > 0.4) {
          bgmEl.currentTime = bgmEl.duration ? t % bgmEl.duration : 0;
        }
        if (shouldPlay) bgmEl.play().catch(() => {});
        else bgmEl.pause();
      }
    }

    function tick(nowMs) {
      if (!isPlaying) return;
      if (!lastRafMs) lastRafMs = nowMs;
      const dt = (nowMs - lastRafMs) / 1000;
      lastRafMs = nowMs;

      if (voiceEl && !voiceEl.paused && !voiceEl.ended && Number.isFinite(voiceEl.currentTime)) {
        currentTime = voiceEl.currentTime;
      } else {
        currentTime += dt;
      }

      if (currentTime >= DATA.totalDurationSec) {
        renderAtTime(DATA.totalDurationSec);
        pause();
        return;
      }
      renderAtTime(currentTime);
      requestAnimationFrame(tick);
    }

    function play() {
      if (currentTime >= DATA.totalDurationSec - 0.1) currentTime = 0;
      isPlaying = true;
      lastRafMs = 0;
      startGate.style.display = "none";
      btnPlay.textContent = "❚❚ 일시정지";
      syncAudioToTime(currentTime, true);
      requestAnimationFrame(tick);
    }
    function pause() {
      isPlaying = false;
      btnPlay.textContent = "▶ 재생";
      syncAudioToTime(currentTime, false);
    }

    btnStart.addEventListener("click", play);
    btnPlay.addEventListener("click", () => (isPlaying ? pause() : play()));
    btnRestart.addEventListener("click", () => { currentTime = 0; renderAtTime(0); play(); });
    seekInput.addEventListener("input", (e) => {
      const nextT = Number(e.target.value);
      renderAtTime(nextT);
      syncAudioToTime(nextT, isPlaying);
    });

    window.__STUDIO_META__ = { totalDurationSec: DATA.totalDurationSec, stageW: DATA.stageW, stageH: DATA.stageH };
    window.__STUDIO_SEEK__ = function(sec) { isPlaying = false; renderAtTime(sec); };

    renderAtTime(0);
  </script>
</body>
</html>`;
}
