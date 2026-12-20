"use client";

import JSZip from "jszip";
import type { EpisodeData, StudioProject } from "@/types/studio";
import { FONT_COMBO_PRESETS, PALETTE_PRESETS } from "@/lib/constants";
import { buildMotionGraphicHtml } from "@/lib/html-motion-builder";
import { blobToBase64, idbGetBlob } from "@/lib/browser-store";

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

function defaultEp(chapterId: string, title: string, summary: string): EpisodeData {
  return {
    chapterId,
    title,
    oneLineMessage: summary || `${title}의 핵심 내용`,
    whyVideo: "핵심 내용을 짧고 또렷하게 전달하기 위함",
    scriptRaw: "",
    scenes: [],
    bgmVolume: 0.16,
    htmlMode: "auto",
    customHtml: "",
  };
}

export interface BrowserWebAppBundle {
  indexHtmlPreview: string;
  files: Array<{
    path: string;
    content: string | Blob;
    isText: boolean;
  }>;
  episodeCount: number;
  fileCount: number;
  totalBytes: number;
}

export async function buildCinemaWebAppInBrowser(
  project: StudioProject,
  assetUrlMap: Record<string, string>
): Promise<BrowserWebAppBundle> {
  const selected = project.chapters.filter((c) => c.selected);
  const targets = selected.length > 0 ? selected : project.chapters.slice(0, 1);

  const palette =
    PALETTE_PRESETS.find((p) => p.id === project.style.paletteId) ||
    PALETTE_PRESETS[0];
  const font =
    FONT_COMBO_PRESETS.find((f) => f.id === project.style.fontComboId) ||
    FONT_COMBO_PRESETS[0];

  const files: BrowserWebAppBundle["files"] = [];
  const copiedPaths = new Set<string>();

  const cinemaEpisodesDeploy: Array<Record<string, unknown>> = [];
  const cinemaEpisodesPreview: Array<Record<string, unknown>> = [];

  for (const ch of targets) {
    const ep =
      project.episodes[ch.id] || defaultEp(ch.id, ch.title, ch.summary);

    // Collect referenced blobs for ZIP / Vercel deploy
    const assetIds = new Set<string>();
    if (ep.voiceAssetId) assetIds.add(ep.voiceAssetId);
    if (ep.bgmAssetId) assetIds.add(ep.bgmAssetId);
    for (const s of ep.scenes) {
      if (s.imageAssetId) assetIds.add(s.imageAssetId);
    }

    for (const aid of assetIds) {
      const asset = project.assets.find((a) => a.id === aid);
      if (!asset) continue;
      const destPath = `assets/${asset.relativePath}`;
      if (copiedPaths.has(destPath)) continue;
      const blob = await idbGetBlob(project.id, asset.relativePath);
      if (blob) {
        copiedPaths.add(destPath);
        files.push({ path: destPath, content: blob, isText: false });
      }
    }

    // 1. Deploy/ZIP version of video HTML (relative ../assets/ paths)
    const portableHtml = buildMotionGraphicHtml({
      project,
      chapter: ch,
      episode: ep,
      assetBaseUrl: "../assets/",
    });
    const htmlRel = `videos/${ch.id}.html`;
    files.push({ path: htmlRel, content: portableHtml, isText: true });

    // 2. Preview version of video HTML (uses live blob: URLs)
    const previewVideoHtml = buildMotionGraphicHtml({
      project,
      chapter: ch,
      episode: ep,
      assetBaseUrl: "./",
      assetUrlMap,
    });
    const previewVideoBlobUrl = URL.createObjectURL(
      new Blob([previewVideoHtml], { type: "text/html;charset=utf-8" })
    );

    const transcript =
      ep.scenes.length > 0
        ? ep.scenes
            .map((s, idx) => `${idx + 1}. [${s.title}] ${s.narration}`)
            .join("\n")
        : ep.scriptRaw;

    const baseEpMeta = {
      id: ch.id,
      title: ep.title || ch.title,
      pages: `${ch.startPage}~${ch.endPage}쪽`,
      oneLineMessage: ep.oneLineMessage || ch.summary,
      summary: ch.summary,
      keyPoints: ch.keyPoints,
      transcript,
      mp4Path: null,
      aspectRatio: project.style.aspectRatio,
    };

    cinemaEpisodesDeploy.push({ ...baseEpMeta, htmlPath: `./${htmlRel}` });
    cinemaEpisodesPreview.push({
      ...baseEpMeta,
      htmlPath: previewVideoBlobUrl,
    });
  }

  const makeIndexHtml = (episodes: Array<Record<string, unknown>>) => {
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
      episodes,
    };

    return `<!DOCTYPE html>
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
    body { background: var(--bg); color: var(--text); font-family: var(--font-body); line-height: 1.6; min-height: 100vh; }
    .container { max-width: 1040px; margin: 0 auto; padding: 28px 20px 64px; }
    header { margin-bottom: 24px; display: flex; flex-direction: column; gap: 10px; }
    .meta-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .pill { display: inline-flex; align-items: center; padding: 5px 12px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-size: 12px; font-weight: 700; }
    .pill-muted { background: var(--surface); color: var(--muted); border: 1px solid color-mix(in srgb, var(--text) 12%, transparent); }
    h1 { font-family: var(--font-heading); font-size: clamp(26px, 4vw, 40px); line-height: 1.25; font-weight: 900; }
    .subtitle { font-size: 15px; color: var(--muted); }
    .episode-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
    .ep-tab { border: 1.5px solid color-mix(in srgb, var(--text) 14%, transparent); background: var(--surface); color: var(--text); border-radius: 14px; padding: 10px 16px; font-size: 13px; font-weight: 700; cursor: pointer; }
    .ep-tab.active { background: var(--accent); border-color: var(--accent); color: #fff; }
    .player-card { background: var(--surface); border: 1px solid color-mix(in srgb, var(--text) 10%, transparent); border-radius: 24px; padding: 18px; box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08); margin-bottom: 24px; }
    .player-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; }
    .stage-wrap { width: 100%; background: #0b0f17; border-radius: 16px; overflow: hidden; display: flex; justify-content: center; align-items: center; }
    .stage-wrap iframe { width: 100%; border: none; display: block; }
    .aspect-16-9 { aspect-ratio: 16 / 9; }
    .aspect-9-16 { max-width: 390px; aspect-ratio: 9 / 16; }
    .info-grid { display: grid; gap: 18px; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); margin-bottom: 24px; }
    .card { background: var(--surface); border: 1px solid color-mix(in srgb, var(--text) 10%, transparent); border-radius: 20px; padding: 20px; }
    .card h2 { font-family: var(--font-heading); font-size: 17px; margin-bottom: 10px; }
    .one-line { font-size: 15px; font-weight: 700; color: var(--accent); margin-bottom: 10px; }
    ul.points { padding-left: 18px; font-size: 14px; color: var(--muted); display: flex; flex-direction: column; gap: 6px; }
    .transcript { white-space: pre-wrap; font-size: 13px; color: var(--muted); max-height: 220px; overflow: auto; }
    .ending-card { background: var(--surface); border: 2px solid color-mix(in srgb, var(--accent) 30%, transparent); border-radius: 22px; padding: 22px; margin-bottom: 28px; }
    .practice-grid { display: grid; gap: 10px; margin-top: 14px; }
    .practice-btn { text-align: left; border: 1.5px solid color-mix(in srgb, var(--text) 12%, transparent); background: var(--bg); color: var(--text); padding: 13px 16px; border-radius: 14px; font-size: 14px; font-weight: 600; cursor: pointer; }
    .practice-btn.chosen { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
    .practice-feedback { margin-top: 12px; font-size: 13px; font-weight: 700; color: var(--accent); min-height: 20px; }
    footer { border-top: 1px solid color-mix(in srgb, var(--text) 12%, transparent); padding-top: 18px; font-size: 12px; color: var(--muted); display: flex; flex-direction: column; gap: 6px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="meta-row">
        <span class="pill">${escapeHtml(appPayload.audience)}</span>
        ${appPayload.schoolBadge ? `<span class="pill pill-muted">${escapeHtml(appPayload.schoolBadge)}</span>` : ""}
        <span class="pill pill-muted">${escapeHtml(appPayload.usageContext)}</span>
      </div>
      <h1>${escapeHtml(appPayload.cinemaTitle)}</h1>
      <p class="subtitle">${escapeHtml(appPayload.subtitle)}</p>
    </header>
    <div id="episode-tabs" class="episode-tabs"></div>
    <section class="player-card">
      <div class="player-top">
        <div><strong id="ep-title" style="font-size:17px;"></strong><span id="ep-pages" style="margin-left:8px;font-size:12px;color:var(--muted);"></span></div>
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
    const tabsEl = document.getElementById("episode-tabs");
    const epTitleEl = document.getElementById("ep-title");
    const epPagesEl = document.getElementById("ep-pages");
    const stageWrap = document.getElementById("stage-wrap");
    const infoGrid = document.getElementById("info-grid");
    const endingMount = document.getElementById("ending-mount");
    function esc(s) { return String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
    function render() {
      const ep = APP.episodes[activeIdx];
      if (!ep) return;
      tabsEl.innerHTML = APP.episodes.length > 1
        ? APP.episodes.map((item, i) => '<button class="ep-tab ' + (i === activeIdx ? "active" : "") + '" data-idx="' + i + '">' + (i + 1) + ". " + esc(item.title) + "</button>").join("")
        : "";
      tabsEl.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { activeIdx = Number(b.dataset.idx); render(); }));
      epTitleEl.textContent = ep.title;
      epPagesEl.textContent = ep.pages;
      const cls = ep.aspectRatio === "9:16" ? "aspect-9-16" : "aspect-16-9";
      stageWrap.innerHTML = '<iframe class="' + cls + '" src="' + esc(ep.htmlPath) + '" allow="autoplay; fullscreen"></iframe>';
      let cards = "";
      if (APP.showSummary) {
        cards += '<div class="card"><h2>핵심 정리</h2><div class="one-line">' + esc(ep.oneLineMessage) + '</div><p style="font-size:14px;color:var(--muted);margin-bottom:10px;">' + esc(ep.summary) + '</p>' +
          (ep.keyPoints && ep.keyPoints.length ? '<ul class="points">' + ep.keyPoints.map((k) => '<li>' + esc(k) + '</li>').join("") + '</ul>' : "") + '</div>';
      }
      if (APP.showTranscript && ep.transcript) {
        cards += '<div class="card"><h2>전체 내레이션 대본</h2><div class="transcript">' + esc(ep.transcript) + '</div></div>';
      }
      infoGrid.innerHTML = cards;
    }
    if (APP.endingAction && !APP.endingAction.includes("별도 활동 없이")) {
      const choices = (APP.practiceChoices || []).filter(Boolean);
      endingMount.innerHTML = '<div class="ending-card"><h2 style="font-family:var(--font-heading);font-size:20px;margin-bottom:6px;">' + esc(APP.endingHeading || "마무리 활동") + '</h2><p style="font-size:14px;color:var(--muted);">' + esc(APP.endingPrompt) + '</p>' +
        (choices.length ? '<div class="practice-grid">' + choices.map((c, i) => '<button class="practice-btn">' + (i + 1) + '. ' + esc(c) + '</button>').join("") + '</div><div id="practice-fb" class="practice-feedback"></div>' : '') + '</div>';
      endingMount.querySelectorAll(".practice-btn").forEach((btn) => btn.addEventListener("click", () => {
        endingMount.querySelectorAll(".practice-btn").forEach((b) => b.classList.remove("chosen"));
        btn.classList.add("chosen");
        const fb = document.getElementById("practice-fb");
        if (fb) fb.textContent = "선택 완료! 오늘의 약속을 기억해 보세요: " + btn.textContent;
      }));
    }
    render();
  </script>
</body>
</html>`;
  };

  const indexHtmlDeploy = makeIndexHtml(cinemaEpisodesDeploy);
  const indexHtmlPreview = makeIndexHtml(cinemaEpisodesPreview);
  files.push({ path: "index.html", content: indexHtmlDeploy, isText: true });

  let totalBytes = 0;
  for (const f of files) {
    totalBytes +=
      typeof f.content === "string"
        ? new Blob([f.content]).size
        : f.content.size;
  }

  return {
    indexHtmlPreview,
    files,
    episodeCount: targets.length,
    fileCount: files.length,
    totalBytes,
  };
}

export async function downloadBrowserWebAppZip(
  project: StudioProject,
  assetUrlMap: Record<string, string>
): Promise<void> {
  const bundle = await buildCinemaWebAppInBrowser(project, assetUrlMap);
  const zip = new JSZip();
  for (const f of bundle.files) {
    zip.file(f.path, f.content);
  }
  const zipBlob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${project.name || "cinema-webapp"}-vercel.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function deployBrowserBundleToVercel(params: {
  project: StudioProject;
  assetUrlMap: Record<string, string>;
  vercelToken: string;
  vercelProjectName: string;
  teamId?: string;
}): Promise<{ deploymentId: string; url: string; projectName: string }> {
  const bundle = await buildCinemaWebAppInBrowser(
    params.project,
    params.assetUrlMap
  );

  // Upload each file to our stateless Vercel proxy one by one so no single request hits 4.5MB
  const uploadedManifest: Array<{ file: string; sha: string; size: number }> =
    [];

  for (const f of bundle.files) {
    const blob =
      typeof f.content === "string"
        ? new Blob([f.content], { type: "text/html;charset=utf-8" })
        : f.content;
    const base64 = await blobToBase64(blob);

    const res = await fetch("/api/deploy/vercel-static", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upload-file",
        vercelToken: params.vercelToken,
        teamId: params.teamId,
        filePath: f.path,
        base64,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `파일 업로드 실패: ${f.path}`);
    }
    uploadedManifest.push({
      file: f.path,
      sha: data.sha,
      size: data.size,
    });
  }

  const deployRes = await fetch("/api/deploy/vercel-static", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "create-deployment",
      vercelToken: params.vercelToken,
      teamId: params.teamId,
      vercelProjectName: params.vercelProjectName,
      files: uploadedManifest,
    }),
  });
  const deployData = await deployRes.json();
  if (!deployRes.ok) {
    throw new Error(deployData.error || "Vercel 배포 실패");
  }
  return deployData;
}
