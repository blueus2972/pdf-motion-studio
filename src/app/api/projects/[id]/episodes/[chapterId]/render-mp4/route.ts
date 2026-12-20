import { NextResponse } from "next/server";
import {
  createDefaultEpisode,
  readProject,
  writeProject,
} from "@/lib/storage";
import { renderEpisodeToMp4 } from "@/lib/mp4-renderer";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string; chapterId: string }> }
) {
  try {
    const { id, chapterId } = await context.params;
    const project = await readProject(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const chapter = project.chapters.find((c) => c.id === chapterId);
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      quality?: "720p" | "1080p";
      fps?: 24 | 30;
    };

    const episode =
      project.episodes[chapterId] ||
      createDefaultEpisode(chapter.id, chapter.title, chapter.summary);

    const rendered = await renderEpisodeToMp4({
      project,
      chapter,
      episode,
      quality: body.quality || "720p",
      fps: body.fps || 24,
    });

    const updated = await writeProject({
      ...project,
      episodes: {
        ...project.episodes,
        [chapterId]: {
          ...episode,
          mp4File: rendered.relativePath,
          mp4UpdatedAt: new Date().toISOString(),
        },
      },
    });

    return NextResponse.json({
      project: updated,
      mp4Url: `/api/projects/${id}/files/${rendered.relativePath}`,
      sizeBytes: rendered.sizeBytes,
      durationSec: rendered.durationSec,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "MP4 렌더링 중 오류가 발생했습니다.",
      },
      { status: 500 }
    );
  }
}
