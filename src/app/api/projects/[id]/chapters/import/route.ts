import { NextResponse } from "next/server";
import { createDefaultEpisode, readProject, writeProject } from "@/lib/storage";
import { parseImportedChapters } from "@/lib/pdf-parser";
import type { StudioProject } from "@/types/studio";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      rawJson?: string;
      project?: StudioProject;
    };
    const project = (await readProject(id)) || body.project;
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (!body.rawJson?.trim()) {
      return NextResponse.json(
        { error: "가져올 JSON 텍스트를 입력해 주세요." },
        { status: 400 }
      );
    }

    const chapters = parseImportedChapters(body.rawJson, project.pages);
    const episodes = { ...project.episodes };
    for (const ch of chapters) {
      if (!episodes[ch.id]) {
        episodes[ch.id] = createDefaultEpisode(ch.id, ch.title, ch.summary);
      }
    }

    const updated = await writeProject({
      ...project,
      id,
      chapters,
      activeChapterId: chapters.find((c) => c.selected)?.id || chapters[0]?.id,
      episodes,
    });

    return NextResponse.json({ project: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "챕터 JSON 파싱에 실패했습니다.",
      },
      { status: 400 }
    );
  }
}
