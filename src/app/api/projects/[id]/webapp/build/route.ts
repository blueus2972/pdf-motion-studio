import { NextResponse } from "next/server";
import { readProject } from "@/lib/storage";
import { buildCinemaWebApp } from "@/lib/webapp-builder";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await readProject(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const result = await buildCinemaWebApp(project);
    return NextResponse.json({
      previewUrl: `/api/projects/${id}/files/06_webapp/index.html`,
      fileCount: result.fileCount,
      totalBytes: result.totalBytes,
      episodeCount: result.episodeCount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "상영관 웹앱 생성 실패" },
      { status: 500 }
    );
  }
}
