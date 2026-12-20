import { NextResponse } from "next/server";
import {
  deleteProjectAsset,
  readProject,
  resolveSafeProjectPath,
  saveProjectAsset,
  writeProject,
} from "@/lib/storage";
import { probeMediaDurationSec } from "@/lib/audio-probe";
import type { AssetCategory } from "@/types/studio";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await readProject(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const category = (formData.get("category") as AssetCategory) || "image";
    const chapterId = (formData.get("chapterId") as string) || undefined;
    const sceneId = (formData.get("sceneId") as string) || undefined;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "업로드할 파일이 없습니다." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const savedAsset = await saveProjectAsset({
      projectId: id,
      category,
      originalName: file.name,
      buffer,
      mimeType: file.type || "application/octet-stream",
      chapterId,
      sceneId,
    });

    if (category === "voice" || category === "bgm" || category === "video") {
      const fullPath = resolveSafeProjectPath(id, savedAsset.relativePath);
      const durationSec = await probeMediaDurationSec(fullPath);
      if (durationSec) {
        savedAsset.durationSec = durationSec;
      }
    }

    const nextEpisodes = { ...project.episodes };
    if (chapterId && nextEpisodes[chapterId]) {
      const ep = { ...nextEpisodes[chapterId] };
      if (category === "voice") {
        ep.voiceAssetId = savedAsset.id;
      } else if (category === "bgm") {
        ep.bgmAssetId = savedAsset.id;
      } else if (category === "image" && sceneId) {
        ep.scenes = ep.scenes.map((s) =>
          s.id === sceneId ? { ...s, imageAssetId: savedAsset.id } : s
        );
      }
      nextEpisodes[chapterId] = ep;
    }

    const updated = await writeProject({
      ...project,
      assets: [...project.assets, savedAsset],
      episodes: nextEpisodes,
    });

    return NextResponse.json({ asset: savedAsset, project: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "파일 업로드 실패" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await readProject(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const assetId = searchParams.get("assetId");
    if (!assetId) {
      return NextResponse.json({ error: "assetId required" }, { status: 400 });
    }

    const target = project.assets.find((a) => a.id === assetId);
    if (target) {
      await deleteProjectAsset(id, target);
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

    const updated = await writeProject({
      ...project,
      assets: project.assets.filter((a) => a.id !== assetId),
      episodes: nextEpisodes,
    });

    return NextResponse.json({ project: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "파일 삭제 실패" },
      { status: 500 }
    );
  }
}
