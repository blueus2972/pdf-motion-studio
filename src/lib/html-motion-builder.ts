import type {
  ChapterItem,
  EpisodeData,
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

  const dur = Math.max(4, Math.round((targetDurationSec / items.length) * 10) / 10);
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

  // Custom AI HTML mode: rewrite relative asset hints if needed
  if (episode.htmlMode === "custom" && episode.customHtml.trim()) {
    let html = episode.customHtml.trim();
    if (assetUrlMap) {
      html = html.replace(
        /(["'])\.\/(0[1-6]_[a-z]+\/[^"']+)(["'])/gi,
        (_m, q1, rel, q2) => `${q1}${resolveAssetUrl(rel)}${q2}`
      );
    } else if (assetBaseUrl !== "./") {
      html = html.replace(
        /(["'])\.\/(0[1-6]_[a-z]+\/[^"']+)(["'])/gi,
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
    Math.round(
      Math.max(cursor, voiceAsset?.durationSec || 0) * 100
    ) / 100
  );

  // Stretch last scene slightly if audio is slightly longer than scene sum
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

  const schoolBadge = [
    project.style.schoolName,
    project.style.schoolYear ? `${project.style.schoolYear}` : "",
    project.style.semester,
  ]
    .filter(Boolean)
    .join(" · ");

  const payload = {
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

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(payload.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${font.googleFontsHref}" rel="stylesheet" />
  <style>
    :root {
      --bg: ${palette.bg};
      --surface: ${palette.surface};
      --text: ${palette.text};
      --muted: ${palette.muted};
      --accent: ${palette.accent};
      --accent-soft: ${palette.accentSoft};
      --font-heading: ${font.headingFamily};
      --font-body: ${font.bodyFamily};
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

    /* Ambient editorial shapes */
    .ambient-orb {
      position: absolute;
      border-radius: 9999px;
      pointer-events: none;
      filter: blur(4px);
      opacity: 0.45;
    }
    .orb-1 {
      width: 560px;
      height: 560px;
      right: -140px;
      top: -160px;
      background: radial-gradient(circle, var(--accent-soft) 0%, transparent 72%);
    }
    .orb-2 {
      width: 480px;
      height: 480px;
      left: -140px;
      bottom: -140px;
      background: radial-gradient(circle, var(--accent-soft) 0%, transparent 70%);
    }

    /* Subtle paper grid */
    .grid-overlay {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 0.06;
      background-image:
        linear-gradient(to right, var(--text) 1px, transparent 1px),
        linear-gradient(to bottom, var(--text) 1px, transparent 1px);
      background-size: 64px 64px;
    }

    /* Top Header inside stage */
    .stage-header {
      position: absolute;
      top: 38px;
      left: 68px;
      right: 68px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      z-index: 20;
      font-size: 22px;
      font-weight: 700;
      color: var(--muted);
    }
    .badge-pill {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      max-width: 56%;
      padding: 10px 24px;
      border-radius: 999px;
      background: var(--surface);
      border: 2px solid color-mix(in srgb, var(--text) 10%, transparent);
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .badge-pill span:last-child {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .badge-dot {
      width: 12px;
      height: 12px;
      flex-shrink: 0;
      border-radius: 999px;
      background: var(--accent);
    }

    /* Scene Layer */
    .scene-container {
      position: absolute;
      top: 126px;
      left: 68px;
      right: 68px;
      bottom: 186px;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10;
      overflow: hidden;
    }

    .scene-card {
      width: 100%;
      height: 100%;
      display: grid;
      gap: ${isPortrait ? "36px" : "52px"};
      align-items: center;
      overflow: hidden;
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
      grid-template-columns: 1fr;
      grid-template-rows: minmax(0, 1fr) auto;
      gap: 28px;
    }
    .layout-quote-center {
      grid-template-columns: 1fr;
      grid-template-rows: minmax(0, 1fr);
      text-align: center;
      justify-items: center;
    }
    .layout-bullet-card {
      grid-template-columns: ${isPortrait ? "1fr" : "1fr 0.9fr"};
      grid-template-rows: ${isPortrait ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)"};
    }

    .text-col {
      display: flex;
      flex-direction: column;
      gap: 22px;
      justify-content: center;
      min-width: 0;
      min-height: 0;
    }
    .layout-hero-bottom .text-col {
      align-items: center;
      text-align: center;
      gap: 14px;
    }
    .layout-quote-center .text-col {
      align-items: center;
      max-width: 1320px;
    }

    .scene-kicker {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      width: fit-content;
      padding: 8px 20px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.01em;
      white-space: nowrap;
    }

    .scene-headline {
      font-family: var(--font-heading);
      font-size: ${isPortrait ? "68px" : "74px"};
      line-height: 1.24;
      font-weight: 900;
      letter-spacing: -0.025em;
      color: var(--text);
      word-break: keep-all;
    }
    .layout-hero-bottom .scene-headline {
      font-size: ${isPortrait ? "62px" : "60px"};
    }
    .layout-quote-center .scene-headline {
      font-size: ${isPortrait ? "76px" : "86px"};
    }

    .hl-word {
      position: relative;
      display: inline-block;
      padding: 0 10px;
      border-radius: 14px;
      transition: transform 0.2s ease;
    }
    .hl-highlighter {
      background: linear-gradient(180deg, transparent 42%, color-mix(in srgb, var(--accent) 32%, transparent) 42%);
      color: var(--accent);
    }
    .hl-scale-pop {
      color: var(--accent);
      font-size: 1.12em;
    }
    .hl-underline {
      color: var(--text);
      box-shadow: inset 0 -14px 0 color-mix(in srgb, var(--accent) 42%, transparent);
    }
    .hl-stamp {
      background: var(--accent);
      color: #ffffff;
      padding: 2px 18px;
      box-shadow: 0 10px 24px color-mix(in srgb, var(--accent) 30%, transparent);
    }

    .scene-subcard {
      background: var(--surface);
      border: 2px solid color-mix(in srgb, var(--text) 10%, transparent);
      border-left: 10px solid var(--accent);
      border-radius: 24px;
      padding: 26px 32px;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08);
      font-size: ${isPortrait ? "30px" : "30px"};
      line-height: 1.5;
      color: var(--muted);
      font-weight: 600;
      word-break: keep-all;
    }

    .visual-col {
      position: relative;
      width: 100%;
      height: 100%;
      min-height: 0;
      max-height: 100%;
      border-radius: 32px;
      overflow: hidden;
      background: var(--surface);
      border: 3px solid color-mix(in srgb, var(--text) 10%, transparent);
      box-shadow: 0 24px 54px rgba(15, 23, 42, 0.12);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .visual-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: var(--surface);
      will-change: transform;
    }

    .fallback-art {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 24px;
      padding: 48px;
      background: linear-gradient(135deg, var(--surface) 0%, var(--accent-soft) 100%);
      text-align: center;
    }
    .fallback-num {
      font-family: var(--font-heading);
      font-size: 168px;
      font-weight: 900;
      line-height: 1;
      color: var(--accent);
      opacity: 0.88;
    }
    .fallback-label {
      font-size: 32px;
      font-weight: 700;
      color: var(--text);
      padding: 12px 28px;
      border-radius: 999px;
      background: var(--surface);
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.08);
    }

    /* Bottom Subtitle & Progress inside stage */
    .stage-footer {
      position: absolute;
      left: 68px;
      right: 68px;
      bottom: 36px;
      z-index: 25;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .caption-bar {
      background: color-mix(in srgb, var(--text) 88%, transparent);
      color: #ffffff;
      border-radius: 20px;
      padding: 16px 32px;
      font-size: ${isPortrait ? "32px" : "28px"};
      line-height: 1.42;
      font-weight: 600;
      text-align: center;
      word-break: keep-all;
      box-shadow: 0 14px 30px rgba(0, 0, 0, 0.22);
    }

    .stage-progress-track {
      width: 100%;
      height: 10px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--text) 14%, transparent);
      overflow: hidden;
    }
    .stage-progress-fill {
      height: 100%;
      width: 0%;
      background: var(--accent);
      border-radius: 999px;
    }

    /* Interactive Player Controls (Hidden in ?render=1 mode) */
    .controls-overlay {
      position: fixed;
      left: 50%;
      bottom: 10px;
      transform: translateX(-50%);
      z-index: 50;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.86);
      backdrop-filter: blur(10px);
      color: #f8fafc;
      font-size: 12px;
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);
      width: min(460px, calc(100vw - 16px));
      opacity: 0.92;
      transition: opacity 0.2s ease;
    }
    .controls-overlay:hover { opacity: 1; }
    .ctrl-btn {
      border: none;
      background: rgba(255, 255, 255, 0.16);
      color: #fff;
      border-radius: 999px;
      padding: 5px 11px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .ctrl-btn:hover { background: rgba(255, 255, 255, 0.28); }
    .ctrl-range {
      flex: 1;
      min-width: 48px;
      accent-color: var(--accent);
      cursor: pointer;
    }
    .ctrl-time {
      font-variant-numeric: tabular-nums;
      font-size: 11px;
      color: #cbd5e1;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* Start Gate for iOS/Mobile Audio Unlock */
    .start-gate {
      position: fixed;
      inset: 0;
      z-index: 60;
      background: rgba(15, 23, 42, 0.72);
      backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .start-card {
      max-width: 440px;
      width: 100%;
      background: #ffffff;
      color: #0f172a;
      border-radius: 24px;
      padding: 28px;
      text-align: center;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
    }
    .start-card h2 { font-size: 20px; font-weight: 800; margin-bottom: 8px; }
    .start-card p { font-size: 13px; color: #475569; margin-bottom: 20px; line-height: 1.5; }
    .start-btn {
      width: 100%;
      border: none;
      border-radius: 14px;
      padding: 14px 20px;
      background: var(--accent);
      color: #fff;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
    }

    body.render-mode .controls-overlay,
    body.render-mode .start-gate {
      display: none !important;
    }
  </style>
</head>
<body>
  <div class="viewport">
    <div id="stage" class="stage">
      <div class="ambient-orb orb-1"></div>
      <div class="ambient-orb orb-2"></div>
      <div class="grid-overlay"></div>

      <div class="stage-header">
        <div class="badge-pill">
          <span class="badge-dot"></span>
          <span id="hdr-title">${escapeHtml(payload.title)}</span>
        </div>
        <div class="badge-pill">
          <span id="hdr-meta">${escapeHtml(
            [payload.audience, payload.schoolBadge, payload.chapterMeta]
              .filter(Boolean)
              .join(" · ")
          )}</span>
        </div>
      </div>

      <div id="scene-mount" class="scene-container"></div>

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
    const IS_RENDER_MODE = params.get("render") === "1";
    if (IS_RENDER_MODE) {
      document.body.classList.add("render-mode");
    }

    const stageEl = document.getElementById("stage");
    const sceneMount = document.getElementById("scene-mount");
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
      const m = Math.floor(s / 60);
      const r = s % 60;
      return m + ":" + String(r).padStart(2, "0");
    }

    function escapeHtmlJs(str) {
      return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function highlightHeadline(text, words, emphasisType, showEmphasis) {
      let html = escapeHtmlJs(text);
      if (!Array.isArray(words) || words.length === 0) return html;
      for (const rawWord of words) {
        const w = String(rawWord || "").trim();
        if (!w) continue;
        const escaped = escapeHtmlJs(w);
        const cls = showEmphasis ? "hl-word hl-" + emphasisType : "hl-word";
        html = html.split(escaped).join('<span class="' + cls + '">' + escaped + "</span>");
      }
      return html;
    }

    let renderedSceneIdx = -1;
    let currentTime = 0;
    let isPlaying = false;
    let lastRafMs = 0;

    function mountSceneDom(scene) {
      const hasVisual = scene.layout !== "quote-center";
      const visualFirst = scene.layout === "split-left" || scene.layout === "hero-bottom";

      const textHtml =
        '<div class="text-col" id="anim-text">' +
          '<div class="scene-kicker"><span>SCENE ' + String(scene.index).padStart(2, "0") + '</span><span>·</span><span>' + escapeHtmlJs(scene.title) + '</span></div>' +
          '<h1 class="scene-headline" id="anim-headline"></h1>' +
          (scene.layout === "bullet-card" || !scene.imageUrl
            ? '<div class="scene-subcard" id="anim-sub">' + escapeHtmlJs(scene.narration) + '</div>'
            : '') +
        '</div>';

      const visualHtml = hasVisual
        ? '<div class="visual-col" id="anim-visual">' +
            (scene.imageUrl
              ? '<img class="visual-img" id="anim-img" src="' + escapeHtmlJs(scene.imageUrl) + '" alt="" />'
              : '<div class="fallback-art">' +
                  '<div class="fallback-num">' + String(scene.index).padStart(2, "0") + '</div>' +
                  '<div class="fallback-label">' + escapeHtmlJs(DATA.protagonist || scene.title) + '</div>' +
                '</div>') +
          '</div>'
        : '';

      const ordered = visualFirst ? (visualHtml + textHtml) : (textHtml + visualHtml);
      sceneMount.innerHTML = '<div class="scene-card layout-' + scene.layout + '" id="scene-card">' + ordered + '</div>';
    }

    function easeOutCubic(x) {
      const c = Math.max(0, Math.min(1, x));
      return 1 - Math.pow(1 - c, 3);
    }

    function renderAtTime(t) {
      currentTime = Math.max(0, Math.min(DATA.totalDurationSec, t));
      const sceneIdx = DATA.scenes.findIndex((s, i) =>
        currentTime >= s.startSec && (currentTime < s.endSec || i === DATA.scenes.length - 1)
      );
      const safeIdx = sceneIdx >= 0 ? sceneIdx : 0;
      const scene = DATA.scenes[safeIdx];

      if (renderedSceneIdx !== safeIdx) {
        renderedSceneIdx = safeIdx;
        mountSceneDom(scene);
      }

      const localT = Math.max(0, currentTime - scene.startSec);
      const localProgress = Math.min(1, localT / Math.max(0.1, scene.durationSec));
      const enterP = easeOutCubic(localT / 0.55);
      const exitP = scene.durationSec - localT < 0.35 && safeIdx < DATA.scenes.length - 1
        ? Math.max(0, (scene.durationSec - localT) / 0.35)
        : 1;

      const cardEl = document.getElementById("scene-card");
      const headlineEl = document.getElementById("anim-headline");
      const imgEl = document.getElementById("anim-img");
      const textCol = document.getElementById("anim-text");
      const visualCol = document.getElementById("anim-visual");

      if (cardEl) {
        cardEl.style.opacity = String(Math.min(enterP, exitP));
        if (scene.transition === "zoom-push") {
          const sc = 0.92 + 0.08 * enterP;
          cardEl.style.transform = "scale(" + sc.toFixed(4) + ")";
        } else if (scene.transition === "card-flip") {
          const ry = (1 - enterP) * 14;
          cardEl.style.transform = "perspective(1400px) rotateY(" + ry.toFixed(2) + "deg)";
        } else {
          const ty = (1 - enterP) * 34;
          cardEl.style.transform = "translateY(" + ty.toFixed(2) + "px)";
        }
      }

      if (textCol) {
        const textP = easeOutCubic((localT - 0.08) / 0.5);
        textCol.style.opacity = String(textP);
        textCol.style.transform = "translateY(" + ((1 - textP) * 26).toFixed(2) + "px)";
      }

      if (headlineEl) {
        const showEmphasis = localT >= 0.45;
        if (DATA.textEntrance === "typewriter") {
          const chars = Math.max(1, Math.floor(scene.headline.length * Math.min(1, localT / 1.1)));
          const slice = scene.headline.slice(0, chars);
          headlineEl.innerHTML = highlightHeadline(slice, scene.highlightWords, DATA.emphasis, showEmphasis);
        } else {
          headlineEl.innerHTML = highlightHeadline(scene.headline, scene.highlightWords, DATA.emphasis, showEmphasis);
        }
      }

      if (visualCol) {
        const visP = easeOutCubic((localT - 0.14) / 0.6);
        visualCol.style.opacity = String(visP);
      }

      if (imgEl) {
        // Gentle Ken Burns motion
        const kbScale = 1.0 + 0.08 * localProgress;
        const kbX = (safeIdx % 2 === 0 ? 1 : -1) * (localProgress - 0.5) * 24;
        imgEl.style.transform = "scale(" + kbScale.toFixed(4) + ") translateX(" + kbX.toFixed(1) + "px)";
      }

      // Caption synced to narration chunks
      if (captionEl) {
        const nar = scene.narration || scene.headline;
        const sentences = nar.split(/(?<=[.!?다요])\s+/).filter(Boolean);
        const capIdx = Math.min(
          sentences.length - 1,
          Math.floor(localProgress * sentences.length)
        );
        captionEl.textContent = sentences[capIdx] || nar;
      }

      const pct = (currentTime / Math.max(0.1, DATA.totalDurationSec)) * 100;
      progressEl.style.width = pct.toFixed(2) + "%";
      seekInput.value = String(currentTime);
      timeLabel.textContent = fmtTime(currentTime) + " / " + fmtTime(DATA.totalDurationSec);

      // BGM fade out in final 2s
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
    btnRestart.addEventListener("click", () => {
      currentTime = 0;
      renderAtTime(0);
      play();
    });
    seekInput.addEventListener("input", (e) => {
      const nextT = Number(e.target.value);
      renderAtTime(nextT);
      syncAudioToTime(nextT, isPlaying);
    });

    // Deterministic MP4 Renderer Hook
    window.__STUDIO_META__ = { totalDurationSec: DATA.totalDurationSec, stageW: DATA.stageW, stageH: DATA.stageH };
    window.__STUDIO_SEEK__ = function(sec) {
      isPlaying = false;
      renderAtTime(sec);
    };

    renderAtTime(0);
  </script>
</body>
</html>`;
}
