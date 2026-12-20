import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import type { StudioProject } from "@/types/studio";
import { FONT_COMBO_PRESETS, PALETTE_PRESETS } from "@/lib/constants";
import {
  createDefaultEpisode,
  ensureProjectDirs,
  getProjectDir,
  resolveSafeProjectPath,
} from "@/lib/storage";
import { buildMotionGraphicHtml } from "@/lib/html-motion-builder";

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJson(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

async function copyAssetIntoWebapp(
  projectId: string,
  webappDir: string,
  relativePath: string
): Promise<boolean> {
  try {
    const src = resolveSafeProjectPath(projectId, relativePath);
    if (!fs.existsSync(src)) return false;
    const dest = path.join(webappDir, "assets", relativePath);
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(src, dest);
    return true;
  } catch {
    return false;
  }
}

export async function buildCinemaWebApp(project: StudioProject): Promise<{
  webappDir: string;
  fileCount: number;
  totalBytes: number;
  episodeCount: number;
}> {
  const projectDir = await ensureProjectDirs(project.id);
  const webappDir = path.join(projectDir, "06_webapp");

  // Rebuild clean output directory
  await fsp.rm(webappDir, { recursive: true, force: true });
  await fsp.mkdir(path.join(webappDir, "videos"), { recursive: true });
  await fsp.mkdir(path.join(webappDir, "assets"), { recursive: true });

  const selectedChapters = project.chapters.filter((c) => c.selected);
  const targetChapters =
    selectedChapters.length > 0
      ? selectedChapters
      : project.chapters.slice(0, 1);

  const palette =
    PALETTE_PRESETS.find((p) => p.id === project.style.paletteId) ||
    PALETTE_PRESETS[0];
  const font =
    FONT_COMBO_PRESETS.find((f) => f.id === project.style.fontComboId) ||
    FONT_COMBO_PRESETS[0];

  const cinemaEpisodes: Array<{
    id: string;
    title: string;
    pages: string;
    oneLineMessage: string;
    summary: string;
    keyPoints: string[];
    transcript: string;
    htmlPath: string;
    mp4Path: string | null;
    aspectRatio: string;
  }> = [];

  for (const ch of targetChapters) {
    const ep =
      project.episodes[ch.id] ||
      createDefaultEpisode(ch.id, ch.title, ch.summary);

    // Copy referenced assets into 06_webapp/assets/<relativePath>
    const assetIds = new Set<string>();
    if (ep.voiceAssetId) assetIds.add(ep.voiceAssetId);
    if (ep.bgmAssetId) assetIds.add(ep.bgmAssetId);
    for (const s of ep.scenes) {
      if (s.imageAssetId) assetIds.add(s.imageAssetId);
    }

    for (const aid of assetIds) {
      const asset = project.assets.find((a) => a.id === aid);
      if (asset) {
        await copyAssetIntoWebapp(project.id, webappDir, asset.relativePath);
      }
    }

    // Build portable HTML motion graphic inside videos/<ch.id>.html
    const portableHtml = buildMotionGraphicHtml({
      project,
      chapter: ch,
      episode: ep,
      assetBaseUrl: "../assets/",
    });
    const htmlRel = `videos/${ch.id}.html`;
    await fsp.writeFile(path.join(webappDir, htmlRel), portableHtml, "utf-8");

    // Copy rendered MP4 if available
    let mp4Rel: string | null = null;
    if (ep.mp4File) {
      try {
        const mp4Src = resolveSafeProjectPath(project.id, ep.mp4File);
        if (fs.existsSync(mp4Src)) {
          mp4Rel = `videos/${ch.id}.mp4`;
          await fsp.copyFile(mp4Src, path.join(webappDir, mp4Rel));
        }
      } catch {
        mp4Rel = null;
      }
    }

    const transcript =
      ep.scenes.length > 0
        ? ep.scenes
            .map((s, idx) => `${idx + 1}. [${s.title}] ${s.narration}`)
            .join("\n")
        : ep.scriptRaw;

    cinemaEpisodes.push({
      id: ch.id,
      title: ep.title || ch.title,
      pages: `${ch.startPage}~${ch.endPage}쪽`,
      oneLineMessage: ep.oneLineMessage || ch.summary,
      summary: ch.summary,
      keyPoints: ch.keyPoints,
      transcript,
      htmlPath: `./${htmlRel}`,
      mp4Path: mp4Rel ? `./${mp4Rel}` : null,
      aspectRatio: project.style.aspectRatio,
    });
  }

  const appPayload = {
    cinemaTitle: project.webapp.cinemaTitle || `${project.name} 상영관`,
    subtitle: project.webapp.subtitle,
    usageContext: project.webapp.usageContext,
    endingAction: project.webapp.endingAction,
    endingHeading: project.webapp.endingHeading,
    endingPrompt: project.webapp.endingPrompt,
    practiceChoices: project.webapp.practiceChoices,
    showHtmlPlayer: project.webapp.showHtmlPlayer,
    showMp4Player: project.webapp.showMp4Player,
    showSummary: project.webapp.showSummary,
    showTranscript: project.webapp.showTranscript,
    attribution: project.webapp.attribution,
    aiDisclosure: project.webapp.aiDisclosure,
    audience: project.style.audience,
    schoolBadge: [
      project.style.schoolName,
      project.style.schoolYear ? `${project.style.schoolYear}학년도` : "",
      project.style.semester,
    ]
      .filter(Boolean)
      .join(" · "),
    episodes: cinemaEpisodes,
  };

  const indexHtml = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(appPayload.cinemaTitle)}</title>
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
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: var(--font-body);
      line-height: 1.6;
      min-height: 100vh;
    }
    .container {
      max-width: 1040px;
      margin: 0 auto;
      padding: 28px 20px 64px;
    }
    header {
      margin-bottom: 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      padding: 5px 12px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 12px;
      font-weight: 700;
    }
    .pill-muted {
      background: var(--surface);
      color: var(--muted);
      border: 1px solid color-mix(in srgb, var(--text) 12%, transparent);
    }
    h1 {
      font-family: var(--font-heading);
      font-size: clamp(26px, 4vw, 40px);
      line-height: 1.25;
      font-weight: 900;
    }
    .subtitle {
      font-size: 15px;
      color: var(--muted);
    }
    .episode-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 18px;
    }
    .ep-tab {
      border: 1.5px solid color-mix(in srgb, var(--text) 14%, transparent);
      background: var(--surface);
      color: var(--text);
      border-radius: 14px;
      padding: 10px 16px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .ep-tab.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
      box-shadow: 0 8px 20px color-mix(in srgb, var(--accent) 26%, transparent);
    }
    .player-card {
      background: var(--surface);
      border: 1px solid color-mix(in srgb, var(--text) 10%, transparent);
      border-radius: 24px;
      padding: 18px;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08);
      margin-bottom: 24px;
    }
    .player-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }
    .mode-switch {
      display: inline-flex;
      gap: 6px;
      background: color-mix(in srgb, var(--text) 6%, transparent);
      padding: 4px;
      border-radius: 12px;
    }
    .mode-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      padding: 6px 12px;
      border-radius: 9px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .mode-btn.active {
      background: var(--surface);
      color: var(--text);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
    }
    .stage-wrap {
      width: 100%;
      background: #0b0f17;
      border-radius: 16px;
      overflow: hidden;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .stage-wrap iframe, .stage-wrap video {
      width: 100%;
      border: none;
      display: block;
    }
    .aspect-16-9 { aspect-ratio: 16 / 9; }
    .aspect-9-16 { max-width: 390px; aspect-ratio: 9 / 16; }

    .info-grid {
      display: grid;
      gap: 18px;
      grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
      margin-bottom: 24px;
    }
    .card {
      background: var(--surface);
      border: 1px solid color-mix(in srgb, var(--text) 10%, transparent);
      border-radius: 20px;
      padding: 20px;
    }
    .card h2 {
      font-family: var(--font-heading);
      font-size: 17px;
      margin-bottom: 10px;
    }
    .one-line {
      font-size: 15px;
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 10px;
    }
    ul.points {
      padding-left: 18px;
      font-size: 14px;
      color: var(--muted);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .transcript {
      white-space: pre-wrap;
      font-size: 13px;
      color: var(--muted);
      max-height: 220px;
      overflow: auto;
    }
    .ending-card {
      background: var(--surface);
      border: 2px solid color-mix(in srgb, var(--accent) 30%, transparent);
      border-radius: 22px;
      padding: 22px;
      margin-bottom: 28px;
    }
    .practice-grid {
      display: grid;
      gap: 10px;
      margin-top: 14px;
    }
    .practice-btn {
      text-align: left;
      border: 1.5px solid color-mix(in srgb, var(--text) 12%, transparent);
      background: var(--bg);
      color: var(--text);
      padding: 13px 16px;
      border-radius: 14px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .practice-btn.chosen {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent);
    }
    .practice-feedback {
      margin-top: 12px;
      font-size: 13px;
      font-weight: 700;
      color: var(--accent);
      min-height: 20px;
    }
    footer {
      border-top: 1px solid color-mix(in srgb, var(--text) 12%, transparent);
      padding-top: 18px;
      font-size: 12px;
      color: var(--muted);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .dl-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 700;
      color: var(--accent);
      text-decoration: none;
    }
    .dl-link:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="meta-row">
        <span class="pill">${escapeHtml(appPayload.audience)}</span>
        ${
          appPayload.schoolBadge
            ? `<span class="pill pill-muted">${escapeHtml(appPayload.schoolBadge)}</span>`
            : ""
        }
        <span class="pill pill-muted">${escapeHtml(appPayload.usageContext)}</span>
      </div>
      <h1>${escapeHtml(appPayload.cinemaTitle)}</h1>
      <p class="subtitle">${escapeHtml(appPayload.subtitle)}</p>
    </header>

    <div id="episode-tabs" class="episode-tabs"></div>

    <section class="player-card">
      <div class="player-top">
        <div>
          <strong id="ep-title" style="font-size:17px;"></strong>
          <span id="ep-pages" style="margin-left:8px;font-size:12px;color:var(--muted);"></span>
        </div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <div id="mode-switch" class="mode-switch"></div>
          <a id="mp4-download" class="dl-link" style="display:none;" download>⬇ MP4 저장</a>
        </div>
      </div>
      <div id="stage-wrap" class="stage-wrap"></div>
    </section>

    <section id="info-grid" class="info-grid"></section>

    <section id="ending-mount"></section>

    <footer>
      <div><strong>출처:</strong> ${escapeHtml(appPayload.attribution)}</div>
      <div><strong>AI 활용 안내:</strong> ${escapeHtml(appPayload.aiDisclosure)}</div>
    </footer>
  </div>

  <script>
    const APP = ${safeJson(appPayload)};
    let activeIdx = 0;
    let playerMode = "html";

    const tabsEl = document.getElementById("episode-tabs");
    const epTitleEl = document.getElementById("ep-title");
    const epPagesEl = document.getElementById("ep-pages");
    const modeSwitchEl = document.getElementById("mode-switch");
    const mp4DlEl = document.getElementById("mp4-download");
    const stageWrap = document.getElementById("stage-wrap");
    const infoGrid = document.getElementById("info-grid");
    const endingMount = document.getElementById("ending-mount");

    function escapeJs(s) {
      return String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function render() {
      const ep = APP.episodes[activeIdx];
      if (!ep) return;

      // Tabs
      if (APP.episodes.length > 1) {
        tabsEl.innerHTML = APP.episodes.map((item, i) =>
          '<button class="ep-tab ' + (i === activeIdx ? "active" : "") + '" data-idx="' + i + '">' +
          (i + 1) + ". " + escapeJs(item.title) + "</button>"
        ).join("");
        tabsEl.querySelectorAll("button").forEach((btn) => {
          btn.addEventListener("click", () => {
            activeIdx = Number(btn.dataset.idx);
            render();
          });
        });
      } else {
        tabsEl.innerHTML = "";
      }

      epTitleEl.textContent = ep.title;
      epPagesEl.textContent = ep.pages;

      const canHtml = APP.showHtmlPlayer && Boolean(ep.htmlPath);
      const canMp4 = APP.showMp4Player && Boolean(ep.mp4Path);
      if (playerMode === "mp4" && !canMp4) playerMode = "html";
      if (playerMode === "html" && !canHtml && canMp4) playerMode = "mp4";

      if (canHtml && canMp4) {
        modeSwitchEl.style.display = "inline-flex";
        modeSwitchEl.innerHTML =
          '<button class="mode-btn ' + (playerMode === "html" ? "active" : "") + '" data-mode="html">웹 모션(HTML)</button>' +
          '<button class="mode-btn ' + (playerMode === "mp4" ? "active" : "") + '" data-mode="mp4">MP4 영상</button>';
        modeSwitchEl.querySelectorAll("button").forEach((b) => {
          b.addEventListener("click", () => {
            playerMode = b.dataset.mode;
            render();
          });
        });
      } else {
        modeSwitchEl.style.display = "none";
      }

      if (canMp4 && ep.mp4Path) {
        mp4DlEl.style.display = "inline-flex";
        mp4DlEl.href = ep.mp4Path;
        mp4DlEl.download = ep.title + ".mp4";
      } else {
        mp4DlEl.style.display = "none";
      }

      const aspectCls = ep.aspectRatio === "9:16" ? "aspect-9-16" : "aspect-16-9";
      if (playerMode === "mp4" && ep.mp4Path) {
        stageWrap.innerHTML = '<video class="' + aspectCls + '" src="' + escapeJs(ep.mp4Path) + '" controls playsinline></video>';
      } else {
        stageWrap.innerHTML = '<iframe class="' + aspectCls + '" src="' + escapeJs(ep.htmlPath) + '" allow="autoplay; fullscreen"></iframe>';
      }

      // Info cards
      let cards = "";
      if (APP.showSummary) {
        cards += '<div class="card"><h2>핵심 정리</h2><div class="one-line">' + escapeJs(ep.oneLineMessage) + '</div>' +
          '<p style="font-size:14px;color:var(--muted);margin-bottom:10px;">' + escapeJs(ep.summary) + '</p>' +
          (ep.keyPoints && ep.keyPoints.length
            ? '<ul class="points">' + ep.keyPoints.map((k) => '<li>' + escapeJs(k) + '</li>').join("") + '</ul>'
            : "") +
          '</div>';
      }
      if (APP.showTranscript && ep.transcript) {
        cards += '<div class="card"><h2>전체 내레이션 대본</h2><div class="transcript">' + escapeJs(ep.transcript) + '</div></div>';
      }
      infoGrid.innerHTML = cards;
    }

    // Ending interactive activity
    if (APP.endingAction && !APP.endingAction.includes("별도 활동 없이")) {
      const choices = (APP.practiceChoices || []).filter(Boolean);
      endingMount.innerHTML =
        '<div class="ending-card">' +
          '<h2 style="font-family:var(--font-heading);font-size:20px;margin-bottom:6px;">' + escapeJs(APP.endingHeading || "마무리 활동") + '</h2>' +
          '<p style="font-size:14px;color:var(--muted);">' + escapeJs(APP.endingPrompt) + '</p>' +
          (choices.length
            ? '<div class="practice-grid">' + choices.map((c, idx) =>
                '<button class="practice-btn" data-choice="' + idx + '">' + (idx + 1) + '. ' + escapeJs(c) + '</button>'
              ).join("") + '</div><div id="practice-fb" class="practice-feedback"></div>'
            : '') +
        '</div>';

      endingMount.querySelectorAll(".practice-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          endingMount.querySelectorAll(".practice-btn").forEach((b) => b.classList.remove("chosen"));
          btn.classList.add("chosen");
          const fb = document.getElementById("practice-fb");
          if (fb) fb.textContent = "선택 완료! 오늘의 약속을 기억해 보세요: " + btn.textContent;
        });
      });
    }

    render();
  </script>
</body>
</html>`;

  await fsp.writeFile(path.join(webappDir, "index.html"), indexHtml, "utf-8");

  // Count built files
  const stats = await collectDirectoryStats(webappDir);

  return {
    webappDir,
    fileCount: stats.fileCount,
    totalBytes: stats.totalBytes,
    episodeCount: cinemaEpisodes.length,
  };
}

async function collectDirectoryStats(
  dir: string
): Promise<{ fileCount: number; totalBytes: number }> {
  let fileCount = 0;
  let totalBytes = 0;

  async function walk(current: string) {
    const entries = await fsp.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else {
        const st = await fsp.stat(full);
        fileCount += 1;
        totalBytes += st.size;
      }
    }
  }

  await walk(dir);
  return { fileCount, totalBytes };
}

export async function buildWebAppZipBuffer(projectId: string): Promise<Buffer> {
  const webappDir = path.join(getProjectDir(projectId), "06_webapp");
  const zip = new JSZip();

  async function walk(current: string, prefix: string) {
    const entries = await fsp.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(full, rel);
      } else {
        const buf = await fsp.readFile(full);
        zip.file(rel, buf);
      }
    }
  }

  await walk(webappDir, "");
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
