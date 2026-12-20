import { NextResponse } from "next/server";
import path from "node:path";
import {
  createDefaultEpisode,
  readProject,
  saveProjectAsset,
  writeProject,
} from "@/lib/storage";
import { parsePdfBuffer } from "@/lib/pdf-parser";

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
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "PDF 파일이 필요합니다." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const savedAsset = await saveProjectAsset({
      projectId: id,
      category: "source",
      originalName: file.name,
      buffer,
      mimeType: file.type || "application/pdf",
    });

    const { pageCount, pages, chapters } = await parsePdfBuffer(buffer);

    const nextEpisodes = { ...project.episodes };
    for (const ch of chapters) {
      if (!nextEpisodes[ch.id]) {
        nextEpisodes[ch.id] = createDefaultEpisode(ch.id, ch.title, ch.summary);
      }
    }

    const baseTitle = path.basename(file.name, path.extname(file.name));
    const updated = await writeProject({
      ...project,
      name:
        project.name === "새 PDF 모션 프로젝트" && baseTitle
          ? baseTitle
          : project.name,
      sourcePdf: {
        filename: file.name,
        storedName: savedAsset.storedName,
        pageCount,
        size: buffer.byteLength,
      },
      pages,
      chapters,
      activeChapterId: chapters[0]?.id,
      assets: [
        ...project.assets.filter((a) => a.category !== "source"),
        savedAsset,
      ],
      episodes: nextEpisodes,
      webapp: {
        ...project.webapp,
        cinemaTitle:
          project.webapp.cinemaTitle === "우리 자료 모션 상영관" && baseTitle
            ? `${baseTitle} 상영관`
            : project.webapp.cinemaTitle,
        attribution: `${file.name} 기반 제작`,
      },
    });

    return NextResponse.json({ project: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `PDF 분석 중 오류: ${err.message}`
            : "PDF 분석 실패",
      },
      { status: 500 }
    );
  }
}
