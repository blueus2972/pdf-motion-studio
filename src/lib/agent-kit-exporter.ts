"use client";

import JSZip from "jszip";
import type { ChapterItem, EpisodeData, StudioProject } from "@/types/studio";
import { buildAgentMasterPrompt } from "@/lib/prompts";
import { idbGetBlob } from "@/lib/browser-store";

export async function downloadAgentWorkspaceKitZip(params: {
  runtimeMode: "local" | "vercel";
  project: StudioProject;
  chapter: ChapterItem;
  episode: EpisodeData;
  templateStyle: "notebook" | "board" | "custom";
}): Promise<void> {
  const { runtimeMode, project, chapter, episode, templateStyle } = params;
  const zip = new JSZip();

  const masterPrompt = buildAgentMasterPrompt(
    project,
    chapter,
    episode,
    project.assets,
    templateStyle
  );

  zip.file("PROMPT_FOR_AGENT.md", masterPrompt);

  zip.file(
    "HOW_TO_USE.txt",
    [
      "============================================================",
      "  Antigravity / Claude Code 하이엔드 모션 그래픽 제작 키트",
      "============================================================",
      "",
      "1. 이 ZIP 파일의 압축을 원하는 폴더에 풉니다.",
      "2. Antigravity 또는 Claude Code에서 압축을 푼 폴더를 엽니다.",
      "3. 아래 한 문장을 그대로 입력합니다:",
      "",
      "   PROMPT_FOR_AGENT.md 파일을 읽고 assets/ 안의 이미지·음성·음악을 연결해서",
      "   index.html 모션 그래픽을 완성해 줘. 완성 후 브라우저에서 여러 장면을 확인해",
      "   글자 겹침·오타·오디오 싱크를 검증하고 수정해 줘.",
      "",
      "4. 완성된 index.html을 바로 실행하거나 Vercel에 배포하고,",
      "   PDF Motion Studio 4단계 [모드 B · HTML 가져오기]에 붙여넣어",
      "   MP4 변환 및 상영관 웹앱 패키징에도 그대로 활용할 수 있습니다!",
    ].join("\n")
  );

  zip.file(
    "source_chapter.txt",
    `# ${chapter.title} (${chapter.startPage}~${chapter.endPage}쪽)\n\n${chapter.rawText}`
  );

  // Collect referenced assets
  const assetIds = new Set<string>();
  if (episode.voiceAssetId) assetIds.add(episode.voiceAssetId);
  if (episode.bgmAssetId) assetIds.add(episode.bgmAssetId);
  for (const s of episode.scenes) {
    if (s.imageAssetId) assetIds.add(s.imageAssetId);
  }

  const includedAssets: Array<{
    id: string;
    category: string;
    filename: string;
    pathInKit: string;
    durationSec?: number;
  }> = [];

  for (const aid of assetIds) {
    const asset = project.assets.find((a) => a.id === aid);
    if (!asset) continue;

    let blob: Blob | null = null;
    if (runtimeMode === "vercel") {
      blob = await idbGetBlob(project.id, asset.relativePath);
    } else {
      const res = await fetch(
        `/api/projects/${project.id}/files/${asset.relativePath}`
      );
      if (res.ok) blob = await res.blob();
    }

    if (blob) {
      const pathInKit = `assets/${asset.relativePath}`;
      zip.file(pathInKit, blob);
      includedAssets.push({
        id: asset.id,
        category: asset.category,
        filename: asset.filename,
        pathInKit: `./${pathInKit}`,
        durationSec: asset.durationSec,
      });
    }
  }

  zip.file(
    "brief.json",
    JSON.stringify(
      {
        projectName: project.name,
        sourcePdf: project.sourcePdf,
        chapter: {
          id: chapter.id,
          group: chapter.group,
          title: chapter.title,
          audience: chapter.audience,
          startPage: chapter.startPage,
          endPage: chapter.endPage,
          summary: chapter.summary,
          keyPoints: chapter.keyPoints,
        },
        style: project.style,
        templateStyle,
        episode: {
          title: episode.title,
          oneLineMessage: episode.oneLineMessage,
          bgmVolume: episode.bgmVolume,
          scenes: episode.scenes,
        },
        assets: includedAssets,
      },
      null,
      2
    )
  );

  const zipBlob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${episode.title || chapter.title}-agent-kit.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
