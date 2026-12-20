import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { getProjectDir } from "@/lib/storage";

interface LocalFileEntry {
  relPath: string;
  fullPath: string;
  size: number;
  sha: string;
  buffer: Buffer;
}

async function collectWebAppFiles(webappDir: string): Promise<LocalFileEntry[]> {
  const results: LocalFileEntry[] = [];

  async function walk(current: string, prefix: string) {
    const entries = await fsp.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(fullPath, relPath);
      } else {
        const buffer = await fsp.readFile(fullPath);
        const sha = crypto.createHash("sha1").update(buffer).digest("hex");
        results.push({
          relPath,
          fullPath,
          size: buffer.byteLength,
          sha,
          buffer,
        });
      }
    }
  }

  await walk(webappDir, "");
  return results;
}

export function sanitizeVercelProjectName(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 56) || `pdf-motion-${Date.now().toString(36)}`
  );
}

export async function deployWebAppToVercel(params: {
  projectId: string;
  vercelToken: string;
  vercelProjectName: string;
  teamId?: string;
}): Promise<{
  deploymentId: string;
  url: string;
  projectName: string;
}> {
  const webappDir = path.join(getProjectDir(params.projectId), "06_webapp");
  const files = await collectWebAppFiles(webappDir);
  if (files.length === 0) {
    throw new Error(
      "배포할 상영관 웹앱 파일이 없습니다. 먼저 '상영관 웹앱 생성' 버튼을 눌러 주세요."
    );
  }

  const projectName = sanitizeVercelProjectName(params.vercelProjectName);
  const query = params.teamId
    ? `?teamId=${encodeURIComponent(params.teamId)}`
    : "";

  // 1. Upload each file content via Vercel v2/files API (supports binary MP4/MP3/PNG)
  for (const file of files) {
    const uploadRes = await fetch(`https://api.vercel.com/v2/files${query}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.vercelToken.trim()}`,
        "Content-Type": "application/octet-stream",
        "x-vercel-digest": file.sha,
        "Content-Length": String(file.size),
      },
      body: new Uint8Array(file.buffer),
    });

    if (!uploadRes.ok && uploadRes.status !== 409) {
      const errText = await uploadRes.text().catch(() => "");
      throw new Error(
        `Vercel 파일 업로드 실패 (${file.relPath}, HTTP ${uploadRes.status}): ${errText.slice(0, 200)}`
      );
    }
  }

  // 2. Create static deployment referencing uploaded SHA digests
  const deployRes = await fetch(
    `https://api.vercel.com/v13/deployments${query}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.vercelToken.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: projectName,
        target: "production",
        projectSettings: {
          framework: null,
        },
        files: files.map((f) => ({
          file: f.relPath,
          sha: f.sha,
          size: f.size,
        })),
      }),
    }
  );

  const deployData = (await deployRes.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    error?: { message?: string };
  };

  if (!deployRes.ok || !deployData.url) {
    throw new Error(
      deployData.error?.message ||
        `Vercel 배포 생성 실패 (HTTP ${deployRes.status})`
    );
  }

  const liveUrl = deployData.url.startsWith("http")
    ? deployData.url
    : `https://${deployData.url}`;

  return {
    deploymentId: deployData.id || `dep_${Date.now()}`,
    url: liveUrl,
    projectName,
  };
}
