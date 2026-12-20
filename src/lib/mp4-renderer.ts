import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright-core";
import type { ChapterItem, EpisodeData, StudioProject } from "@/types/studio";
import {
  getMimeTypeFromExt,
  getProjectDir,
  resolveSafeProjectPath,
} from "@/lib/storage";
import { buildMotionGraphicHtml } from "@/lib/html-motion-builder";

const BROWSER_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];

function findInstalledBrowser(): string {
  for (const candidate of BROWSER_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    "Chrome 또는 Microsoft Edge 실행 파일을 찾을 수 없습니다. Chrome/Edge 설치 후 다시 시도해 주세요."
  );
}

async function startStaticProjectServer(projectDir: string): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  const root = path.resolve(projectDir);
  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      const rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, "");
      const target = path.resolve(root, rel);
      if (!target.startsWith(root + path.sep) && target !== root) {
        res.statusCode = 403;
        res.end("Forbidden");
        return;
      }
      const buf = await fsp.readFile(target);
      res.setHeader("Content-Type", getMimeTypeFromExt(target));
      res.statusCode = 200;
      res.end(buf);
    } catch {
      res.statusCode = 404;
      res.end("Not found");
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const addr = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

export interface RenderMp4Options {
  project: StudioProject;
  chapter: ChapterItem;
  episode: EpisodeData;
  quality?: "720p" | "1080p";
  fps?: 24 | 30;
}

export async function renderEpisodeToMp4(options: RenderMp4Options): Promise<{
  relativePath: string;
  sizeBytes: number;
  durationSec: number;
}> {
  if (process.env.VERCEL === "1") {
    throw new Error(
      "실제 MP4 렌더링(Chrome + FFmpeg)은 PC 로컬 실행 모드에서 지원됩니다. 웹 버전에서는 HTML 모션 영상 생성, 상영관 웹앱 빌드, ZIP 다운로드 및 Vercel 배포를 이용할 수 있습니다."
    );
  }

  const { project, chapter, episode } = options;
  const quality = options.quality || "720p";
  const fps = options.fps || 24;

  const isPortrait = project.style.aspectRatio === "9:16";
  const width = isPortrait
    ? quality === "1080p"
      ? 1080
      : 720
    : quality === "1080p"
    ? 1920
    : 1280;
  const height = isPortrait
    ? quality === "1080p"
      ? 1920
      : 1280
    : quality === "1080p"
    ? 1080
    : 720;

  const projectDir = getProjectDir(project.id);
  const videoDir = path.join(projectDir, "05_video");
  await fsp.mkdir(videoDir, { recursive: true });

  // Always build fresh renderable HTML referencing project-root relative paths (../02_images/...)
  const renderHtml = buildMotionGraphicHtml({
    project,
    chapter,
    episode,
    assetBaseUrl: "/",
  });
  const renderHtmlName = `${chapter.id}_render.html`;
  const renderHtmlPath = path.join(videoDir, renderHtmlName);
  await fsp.writeFile(renderHtmlPath, renderHtml, "utf-8");

  const voiceAsset = project.assets.find((a) => a.id === episode.voiceAssetId);
  const bgmAsset = project.assets.find((a) => a.id === episode.bgmAssetId);

  const sceneSum = episode.scenes.reduce(
    (acc, s) => acc + Math.max(2, Number(s.durationSec) || 6),
    0
  );
  const durationSec = Math.max(
    4,
    Math.min(
      300,
      Math.round(
        Math.max(sceneSum, voiceAsset?.durationSec || 0, project.style.targetDurationSec || 12) *
          100
      ) / 100
    )
  );
  const totalFrames = Math.max(24, Math.ceil(durationSec * fps));

  const outputRelative = `05_video/${chapter.id}.mp4`;
  const outputFullPath = resolveSafeProjectPath(project.id, outputRelative);

  const executablePath = findInstalledBrowser();
  const { server, baseUrl } = await startStaticProjectServer(projectDir);

  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;

  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-gpu-sandbox",
        "--autoplay-policy=no-user-gesture-required",
      ],
    });

    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });

    await page.goto(`${baseUrl}/05_video/${renderHtmlName}?render=1`, {
      waitUntil: "networkidle",
      timeout: 30000,
    });

    // Wait briefly for web fonts to settle
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((r) => setTimeout(r, 2500)),
        ]);
      }
    });

    const hasSeekHook = await page.evaluate(
      () => typeof (window as unknown as Record<string, unknown>).__STUDIO_SEEK__ === "function"
    );

    const voicePath = voiceAsset
      ? resolveSafeProjectPath(project.id, voiceAsset.relativePath)
      : null;
    const bgmPath = bgmAsset
      ? resolveSafeProjectPath(project.id, bgmAsset.relativePath)
      : null;

    // Build FFmpeg arguments
    const ffArgs: string[] = [
      "-y",
      "-f",
      "image2pipe",
      "-vcodec",
      "mjpeg",
      "-framerate",
      String(fps),
      "-i",
      "pipe:0",
    ];

    if (voicePath && bgmPath) {
      ffArgs.push("-i", voicePath);
      ffArgs.push("-stream_loop", "-1", "-i", bgmPath);
      const fadeStart = Math.max(0, durationSec - 2).toFixed(2);
      const vol = Math.max(0.05, Math.min(0.6, episode.bgmVolume ?? 0.16)).toFixed(2);
      ffArgs.push(
        "-filter_complex",
        `[2:a]volume=${vol},atrim=0:${durationSec.toFixed(2)},afade=t=out:st=${fadeStart}:d=2[bgm];[1:a][bgm]amix=inputs=2:duration=longest:dropout_transition=2[aout]`,
        "-map",
        "0:v:0",
        "-map",
        "[aout]"
      );
    } else if (voicePath) {
      ffArgs.push("-i", voicePath, "-map", "0:v:0", "-map", "1:a:0");
    } else if (bgmPath) {
      const fadeStart = Math.max(0, durationSec - 2).toFixed(2);
      const vol = Math.max(0.08, Math.min(0.8, episode.bgmVolume ?? 0.25)).toFixed(2);
      ffArgs.push(
        "-stream_loop",
        "-1",
        "-i",
        bgmPath,
        "-filter_complex",
        `[1:a]volume=${vol},atrim=0:${durationSec.toFixed(2)},afade=t=out:st=${fadeStart}:d=2[aout]`,
        "-map",
        "0:v:0",
        "-map",
        "[aout]"
      );
    } else {
      ffArgs.push(
        "-f",
        "lavfi",
        "-i",
        "anullsrc=channel_layout=stereo:sample_rate=44100",
        "-map",
        "0:v:0",
        "-map",
        "1:a:0"
      );
    }

    ffArgs.push(
      "-t",
      durationSec.toFixed(2),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "21",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      outputFullPath
    );

    const ffmpeg = spawn("ffmpeg", ffArgs, {
      stdio: ["pipe", "ignore", "pipe"],
    });

    let stderrText = "";
    ffmpeg.stderr?.on("data", (chunk) => {
      stderrText += chunk.toString();
    });

    const ffmpegDone = new Promise<void>((resolve, reject) => {
      ffmpeg.on("error", reject);
      ffmpeg.on("close", (code) => {
        if (code === 0) resolve();
        else
          reject(
            new Error(
              `FFmpeg 인코딩 실패 (code ${code}): ${stderrText.slice(-500)}`
            )
          );
      });
    });

    // Capture frames deterministically and pipe to FFmpeg stdin
    const frameIntervalMs = Math.round(1000 / fps);
    for (let f = 0; f < totalFrames; f++) {
      const tSec = f / fps;
      if (hasSeekHook) {
        await page.evaluate((sec) => {
          (
            window as unknown as { __STUDIO_SEEK__: (s: number) => void }
          ).__STUDIO_SEEK__(sec);
        }, tSec);
      } else if (f > 0) {
        await page.waitForTimeout(frameIntervalMs);
      }

      const jpegBuffer = await page.screenshot({
        type: "jpeg",
        quality: 88,
      });

      if (!ffmpeg.stdin.write(jpegBuffer)) {
        await new Promise<void>((resolve) => ffmpeg.stdin.once("drain", resolve));
      }
    }

    ffmpeg.stdin.end();
    await ffmpegDone;

    const stat = await fsp.stat(outputFullPath);
    return {
      relativePath: outputRelative,
      sizeBytes: stat.size,
      durationSec,
    };
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
}
