import fsp from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  createDefaultEpisode,
  ensureProjectDirs,
  readProject,
  writeProject,
} from "@/lib/storage";
import { buildMotionGraphicHtml } from "@/lib/html-motion-builder";
import type { StudioProject } from "@/types/studio";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string; chapterId: string }> }
) {
  try {
    const { id, chapterId } = await context.params;
    const body = (await req.json().catch(() => ({}))) as {
      project?: StudioProject;
    };
    const project = (await readProject(id)) || body.project;
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const chapter = project.chapters.find((c) => c.id === chapterId);
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const episode =
      project.episodes[chapterId] ||
      createDefaultEpisode(chapter.id, chapter.title, chapter.summary);

    const html = buildMotionGraphicHtml({
      project,
      chapter,
      episode,
      assetBaseUrl: `/api/projects/${id}/files/`,
    });

    const projectDir = await ensureProjectDirs(id);
    const relativePath = `05_video/${chapterId}.html`;
    await fsp.writeFile(path.join(projectDir, relativePath), html, "utf-8");

    const updated = await writeProject({
      ...project,
      id,
      episodes: {
        ...project.episodes,
        [chapterId]: {
          ...episode,
          builtHtmlFile: relativePath,
        },
      },
    });

    return NextResponse.json({
      project: updated,
      relativePath,
      previewUrl: `/api/projects/${id}/files/${relativePath}`,
      htmlContent: html,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "HTML 영상 빌드 실패" },
      { status: 500 }
    );
  }
}
