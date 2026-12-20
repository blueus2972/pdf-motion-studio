import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import type {
  AssetCategory,
  AssetFile,
  EpisodeData,
  ProjectSummary,
  StudioProject,
} from "@/types/studio";
import {
  DEFAULT_STYLE_CONFIG,
  DEFAULT_VERIFICATION,
  DEFAULT_WEBAPP_CONFIG,
} from "@/lib/constants";

export const IS_VERCEL_RUNTIME = process.env.VERCEL === "1";

export const WORKSPACE_ROOT = IS_VERCEL_RUNTIME
  ? path.join(os.tmpdir(), "pdf-motion-studio", "projects")
  : path.join(process.cwd(), "workspace", "projects");

const CATEGORY_FOLDERS: Record<AssetCategory, string> = {
  source: "01_source",
  image: "02_images",
  voice: "03_voice",
  bgm: "04_bgm",
  video: "05_video",
  html: "05_video",
  webapp: "06_webapp",
};

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "");
}

export function sanitizeFilename(raw: string): string {
  const ext = path.extname(raw).toLowerCase().replace(/[^a-z0-9.]/g, "");
  const base = path
    .basename(raw, path.extname(raw))
    .replace(/[^a-zA-Z0-9가-힣_-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 64);
  return `${base || "file"}${ext}`;
}

export function getProjectDir(projectId: string): string {
  const safeId = sanitizeId(projectId);
  if (!safeId) throw new Error("Invalid project ID");
  return path.join(WORKSPACE_ROOT, safeId);
}

export async function ensureProjectDirs(projectId: string): Promise<string> {
  const root = getProjectDir(projectId);
  await fs.mkdir(root, { recursive: true });
  const folders = new Set(Object.values(CATEGORY_FOLDERS));
  await Promise.all(
    Array.from(folders).map((folder) =>
      fs.mkdir(path.join(root, folder), { recursive: true })
    )
  );
  return root;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
  const entries = await fs.readdir(WORKSPACE_ROOT, { withFileTypes: true });
  const summaries: ProjectSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const project = await readProject(entry.name);
      if (!project) continue;
      summaries.push({
        id: project.id,
        name: project.name,
        updatedAt: project.updatedAt,
        sourcePdfName: project.sourcePdf?.filename,
        pageCount: project.sourcePdf?.pageCount ?? project.pages.length,
        chapterCount: project.chapters.length,
        selectedChapterCount: project.chapters.filter((c) => c.selected).length,
        assetCount: project.assets.length,
        lastDeployUrl: project.deployments.find((d) => d.url)?.url,
      });
    } catch {
      // Ignore malformed project directories
    }
  }

  return summaries.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function readProject(
  projectId: string
): Promise<StudioProject | null> {
  const filePath = path.join(getProjectDir(projectId), "project.json");
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw) as StudioProject;
  } catch {
    return null;
  }
}

export async function writeProject(project: StudioProject): Promise<StudioProject> {
  await ensureProjectDirs(project.id);
  const updated: StudioProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  const filePath = path.join(getProjectDir(project.id), "project.json");
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(updated, null, 2), "utf-8");
  await fs.rename(tempPath, filePath);
  return updated;
}

export async function createProject(name?: string): Promise<StudioProject> {
  const now = new Date();
  const stamp = now
    .toISOString()
    .replace(/[-:T]/g, "")
    .slice(0, 12);
  const rand = crypto.randomBytes(3).toString("hex");
  const id = `proj_${stamp}_${rand}`;

  const project: StudioProject = {
    id,
    name: name?.trim() || "새 PDF 모션 프로젝트",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    pages: [],
    chapters: [],
    style: { ...DEFAULT_STYLE_CONFIG },
    assets: [],
    episodes: {},
    webapp: { ...DEFAULT_WEBAPP_CONFIG },
    verification: { ...DEFAULT_VERIFICATION },
    deployments: [],
  };

  return writeProject(project);
}

export async function deleteProject(projectId: string): Promise<void> {
  const dir = getProjectDir(projectId);
  await fs.rm(dir, { recursive: true, force: true });
}

export async function saveProjectAsset(params: {
  projectId: string;
  category: AssetCategory;
  originalName: string;
  buffer: Buffer;
  mimeType: string;
  durationSec?: number;
  chapterId?: string;
  sceneId?: string;
}): Promise<AssetFile> {
  const root = await ensureProjectDirs(params.projectId);
  const folder = CATEGORY_FOLDERS[params.category];
  const id = `asset_${crypto.randomBytes(5).toString("hex")}`;
  const cleanName = sanitizeFilename(params.originalName);
  const storedName = `${id}_${cleanName}`;
  const relativePath = `${folder}/${storedName}`;
  const fullPath = path.join(root, folder, storedName);

  await fs.writeFile(fullPath, params.buffer);

  return {
    id,
    category: params.category,
    filename: params.originalName,
    storedName,
    relativePath,
    mimeType: params.mimeType || "application/octet-stream",
    size: params.buffer.byteLength,
    durationSec: params.durationSec,
    chapterId: params.chapterId,
    sceneId: params.sceneId,
    createdAt: new Date().toISOString(),
  };
}

export function resolveSafeProjectPath(
  projectId: string,
  relativePath: string
): string {
  const root = path.resolve(getProjectDir(projectId));
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const resolved = path.resolve(root, normalized);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw new Error("Path traversal blocked");
  }
  return resolved;
}

export async function deleteProjectAsset(
  projectId: string,
  asset: AssetFile
): Promise<void> {
  try {
    const fullPath = resolveSafeProjectPath(projectId, asset.relativePath);
    await fs.unlink(fullPath);
  } catch {
    // Ignore if already deleted
  }
}

export function createDefaultEpisode(
  chapterId: string,
  chapterTitle: string,
  summary: string
): EpisodeData {
  return {
    chapterId,
    title: chapterTitle,
    oneLineMessage: summary || `${chapterTitle}의 핵심 내용을 1분 안에 이해한다`,
    whyVideo: "글보다 핵심 키워드와 그림·목소리로 들으면 훨씬 빠르게 기억에 남는다",
    scriptRaw: "",
    scenes: [],
    bgmVolume: 0.16,
    htmlMode: "auto",
    customHtml: "",
  };
}

export function getMimeTypeFromExt(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const map: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".zip": "application/zip",
  };
  return map[ext] || "application/octet-stream";
}
