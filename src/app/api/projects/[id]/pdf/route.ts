import { NextResponse } from "next/server";
import path from "node:path";
import {
  createDefaultEpisode,
  readProject,
  saveProjectAsset,
  writeProject,
} from "@/lib/storage";
import { parsePdfBuffer } from "@/lib/pdf-parser";
import type { ChapterItem, PdfPageData, StudioProject } from "@/types/studio";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const contentType = req.headers.get("content-type") || "";

    // Path A: Pre-parsed JSON from browser (bypasses Vercel 4.5MB limit & supports huge PDFs)
    if (contentType.includes("application/json")) {
      const body = (await req.json()) as {
        project?: StudioProject;
        filename: string;
        size: number;
        pageCount: number;
        pages: PdfPageData[];
        chapters: ChapterItem[];
      };

      const existing = (await readProject(id)) || body.project;
      if (!existing) {
        return NextResponse.json(
          { error: "Project not found" },
          { status: 404 }
        );
      }

      const nextEpisodes = { ...existing.episodes };
      for (const ch of body.chapters || []) {
        if (!nextEpisodes[ch.id]) {
          nextEpisodes[ch.id] = createDefaultEpisode(ch.id, ch.title, ch.summary);
        }
      }

      const baseTitle = path.basename(
        body.filename || "document.pdf",
        path.extname(body.filename || "document.pdf")
      );

      const updated = await writeProject({
        ...existing,
        id,
        name:
          existing.name === "새 PDF 모션 프로젝트" && baseTitle
            ? baseTitle
            : existing.name,
        sourcePdf: {
          filename: body.filename || "document.pdf",
          storedName: body.filename || "document.pdf",
          pageCount: body.pageCount || body.pages?.length || 0,
          size: body.size || 0,
        },
        pages: body.pages || [],
        chapters: body.chapters || [],
        activeChapterId: body.chapters?.[0]?.id,
        episodes: nextEpisodes,
        webapp: {
          ...existing.webapp,
          cinemaTitle:
            existing.webapp.cinemaTitle === "우리 자료 모션 상영관" && baseTitle
              ? `${baseTitle} 상영관`
              : existing.webapp.cinemaTitle,
          attribution: `${body.filename || "원본 PDF"} 기반 제작`,
        },
      });

      return NextResponse.json({ project: updated });
    }

    // Path B: Direct multipart PDF upload (local mode / API clients)
    const project = await readProject(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "PDF 파일이 필요합니다." },
        { status: 400 }
      );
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
