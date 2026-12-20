"use client";

import type {
  AssetCategory,
  AssetFile,
  ProjectSummary,
  StudioProject,
} from "@/types/studio";
import {
  DEFAULT_STYLE_CONFIG,
  DEFAULT_VERIFICATION,
  DEFAULT_WEBAPP_CONFIG,
} from "@/lib/constants";

const DB_NAME = "pdf_motion_studio_db_v1";
const DB_VERSION = 1;
const STORE_PROJECTS = "projects";
const STORE_BLOBS = "blobs";

const CATEGORY_FOLDERS: Record<AssetCategory, string> = {
  source: "01_source",
  image: "02_images",
  voice: "03_voice",
  bgm: "04_bgm",
  video: "05_video",
  html: "05_video",
  webapp: "06_webapp",
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

function shortHex(len = 6): string {
  const arr = new Uint8Array(Math.ceil(len / 2));
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, len);
}

function sanitizeFilename(raw: string): string {
  const dot = raw.lastIndexOf(".");
  const ext =
    dot >= 0 ? raw.slice(dot).toLowerCase().replace(/[^a-z0-9.]/g, "") : "";
  const base = (dot >= 0 ? raw.slice(0, dot) : raw)
    .replace(/[^a-zA-Z0-9가-힣_-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 64);
  return `${base || "file"}${ext}`;
}

export async function idbListProjects(): Promise<ProjectSummary[]> {
  const db = await openDb();
  const projects = await new Promise<StudioProject[]>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => resolve((req.result || []) as StudioProject[]);
    req.onerror = () => reject(req.error);
  });

  return projects
    .map((project) => ({
      id: project.id,
      name: project.name,
      updatedAt: project.updatedAt,
      sourcePdfName: project.sourcePdf?.filename,
      pageCount: project.sourcePdf?.pageCount ?? project.pages.length,
      chapterCount: project.chapters.length,
      selectedChapterCount: project.chapters.filter((c) => c.selected).length,
      assetCount: project.assets.length,
      lastDeployUrl: project.deployments.find((d) => d.url)?.url,
    }))
    .sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
}

export async function idbGetProject(id: string): Promise<StudioProject | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => resolve((req.result as StudioProject) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSaveProject(
  project: StudioProject
): Promise<StudioProject> {
  const db = await openDb();
  const updated: StudioProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    tx.objectStore(STORE_PROJECTS).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return updated;
}

export async function idbCreateProject(name?: string): Promise<StudioProject> {
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:T]/g, "").slice(0, 12);
  const id = `proj_${stamp}_${shortHex(6)}`;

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

  return idbSaveProject(project);
}

export async function idbDeleteProject(projectId: string): Promise<void> {
  const db = await openDb();
  const project = await idbGetProject(projectId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_BLOBS], "readwrite");
    tx.objectStore(STORE_PROJECTS).delete(projectId);
    if (project) {
      const blobStore = tx.objectStore(STORE_BLOBS);
      for (const a of project.assets) {
        blobStore.delete(`${projectId}/${a.relativePath}`);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function measureAudioDurationInBrowser(
  file: File
): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    const done = (val?: number) => {
      URL.revokeObjectURL(url);
      resolve(val);
    };
    audio.onloadedmetadata = () => {
      const d = audio.duration;
      if (Number.isFinite(d) && d > 0) {
        done(Math.round(d * 100) / 100);
      } else {
        done(undefined);
      }
    };
    audio.onerror = () => done(undefined);
    audio.src = url;
  });
}

export async function idbSaveAsset(params: {
  project: StudioProject;
  file: File;
  category: AssetCategory;
  chapterId?: string;
  sceneId?: string;
}): Promise<{ asset: AssetFile; project: StudioProject }> {
  const folder = CATEGORY_FOLDERS[params.category];
  const id = `asset_${shortHex(10)}`;
  const cleanName = sanitizeFilename(params.file.name);
  const storedName = `${id}_${cleanName}`;
  const relativePath = `${folder}/${storedName}`;

  let durationSec: number | undefined;
  if (params.category === "voice" || params.category === "bgm") {
    durationSec = await measureAudioDurationInBrowser(params.file);
  }

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, "readwrite");
    tx.objectStore(STORE_BLOBS).put(
      params.file,
      `${params.project.id}/${relativePath}`
    );
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  const asset: AssetFile = {
    id,
    category: params.category,
    filename: params.file.name,
    storedName,
    relativePath,
    mimeType: params.file.type || "application/octet-stream",
    size: params.file.size,
    durationSec,
    chapterId: params.chapterId,
    sceneId: params.sceneId,
    createdAt: new Date().toISOString(),
  };

  const nextEpisodes = { ...params.project.episodes };
  if (params.chapterId && nextEpisodes[params.chapterId]) {
    const ep = { ...nextEpisodes[params.chapterId] };
    if (params.category === "voice") {
      ep.voiceAssetId = asset.id;
    } else if (params.category === "bgm") {
      ep.bgmAssetId = asset.id;
    } else if (params.category === "image" && params.sceneId) {
      ep.scenes = ep.scenes.map((s) =>
        s.id === params.sceneId ? { ...s, imageAssetId: asset.id } : s
      );
    }
    nextEpisodes[params.chapterId] = ep;
  }

  const updated = await idbSaveProject({
    ...params.project,
    assets: [...params.project.assets, asset],
    episodes: nextEpisodes,
  });

  return { asset, project: updated };
}

export async function idbDeleteAsset(
  project: StudioProject,
  assetId: string
): Promise<StudioProject> {
  const target = project.assets.find((a) => a.id === assetId);
  if (target) {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, "readwrite");
      tx.objectStore(STORE_BLOBS).delete(
        `${project.id}/${target.relativePath}`
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  const nextEpisodes = { ...project.episodes };
  for (const key of Object.keys(nextEpisodes)) {
    const ep = nextEpisodes[key];
    nextEpisodes[key] = {
      ...ep,
      voiceAssetId: ep.voiceAssetId === assetId ? undefined : ep.voiceAssetId,
      bgmAssetId: ep.bgmAssetId === assetId ? undefined : ep.bgmAssetId,
      scenes: ep.scenes.map((s) =>
        s.imageAssetId === assetId ? { ...s, imageAssetId: undefined } : s
      ),
    };
  }

  return idbSaveProject({
    ...project,
    assets: project.assets.filter((a) => a.id !== assetId),
    episodes: nextEpisodes,
  });
}

export async function idbGetBlob(
  projectId: string,
  relativePath: string
): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, "readonly");
    const req = tx.objectStore(STORE_BLOBS).get(`${projectId}/${relativePath}`);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbBuildBlobUrlMap(
  project: StudioProject
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const asset of project.assets) {
    if (asset.category === "source") continue;
    const blob = await idbGetBlob(project.id, asset.relativePath);
    if (blob) {
      map[asset.relativePath] = URL.createObjectURL(blob);
    }
  }
  return map;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || "");
      const idx = str.indexOf(",");
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
