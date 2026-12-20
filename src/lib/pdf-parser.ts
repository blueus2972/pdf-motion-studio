import crypto from "node:crypto";
import type { ChapterItem, PdfPageData } from "@/types/studio";
import { extractJsonFromText } from "@/lib/json-utils";
import {
  buildChaptersFromPages,
  cleanLine,
  joinPagesText,
  type OutlineEntry,
} from "@/lib/chapter-builder";

export { extractJsonFromText };

export async function parsePdfBuffer(buffer: Buffer): Promise<{
  pageCount: number;
  pages: PdfPageData[];
  chapters: ChapterItem[];
}> {
  // Preload worker module on globalThis so pdfjs-dist works inside Vercel serverless bundles
  if (!(globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker) {
    const workerMod = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker =
      workerMod;
  }

  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(buffer);

  const loadingTask = pdfjs.getDocument({
    data,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  });

  const doc = await loadingTask.promise;
  const pageCount = doc.numPages;
  const pages: PdfPageData[] = [];

  for (let i = 1; i <= pageCount; i++) {
    const page = await doc.getPage(i);
    const textContent = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = "";
    let lastY: number | null = null;

    for (const rawItem of textContent.items) {
      if (!("str" in rawItem)) continue;
      const item = rawItem as {
        str: string;
        hasEOL?: boolean;
        transform?: number[];
      };
      const y = Array.isArray(item.transform) ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine +=
          currentLine && !currentLine.endsWith(" ") && !item.str.startsWith(" ")
            ? ` ${item.str}`
            : item.str;
      }
      if (item.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = "";
        lastY = null;
      } else {
        lastY = y;
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const text = lines.join("\n").trim();
    pages.push({
      pageNumber: i,
      text,
      charCount: text.length,
    });
  }

  const outlineEntries: OutlineEntry[] = [];
  try {
    const outline = await doc.getOutline();
    if (Array.isArray(outline) && outline.length > 0) {
      for (const item of outline) {
        let dest = item.dest;
        if (typeof dest === "string") {
          dest = await doc.getDestination(dest);
        }
        if (Array.isArray(dest) && dest[0]) {
          try {
            const pageIndex = await doc.getPageIndex(dest[0]);
            const title = cleanLine(item.title || "");
            if (title) {
              outlineEntries.push({
                title,
                pageNumber: pageIndex + 1,
              });
            }
          } catch {
            // Skip invalid destination
          }
        }
      }
    }
  } catch {
    // Fallback to heuristics
  }

  const chapters = buildChaptersFromPages(pages, outlineEntries);
  await doc.destroy();
  return { pageCount, pages, chapters };
}

export function parseImportedChapters(
  rawInput: string,
  pages: PdfPageData[]
): ChapterItem[] {
  const parsed = extractJsonFromText(rawInput) as
    | { chapters?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>;

  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.chapters)
    ? parsed.chapters
    : [];

  if (list.length === 0) {
    throw new Error("chapters 배열이 비어 있습니다.");
  }

  const maxPage = Math.max(1, pages.length);

  return list.map((item, idx) => {
    const startPage = Math.min(
      maxPage,
      Math.max(1, Number(item.startPage ?? item.start_page ?? 1) || 1)
    );
    const endPage = Math.min(
      maxPage,
      Math.max(
        startPage,
        Number(item.endPage ?? item.end_page ?? startPage) || startPage
      )
    );
    const rawText =
      typeof item.rawText === "string" && item.rawText.trim()
        ? item.rawText.trim()
        : joinPagesText(pages, startPage, endPage);

    const keyPoints = Array.isArray(item.keyPoints ?? item.key_points)
      ? ((item.keyPoints ?? item.key_points) as unknown[])
          .map((k) => String(k).trim())
          .filter(Boolean)
      : [];

    return {
      id: `ch_ai_${idx + 1}_${crypto.randomBytes(2).toString("hex")}`,
      title: String(item.title || `챕터 ${idx + 1}`).trim(),
      startPage,
      endPage,
      summary: String(item.summary || "").trim(),
      keyPoints,
      rawText,
      selected: Boolean(item.selected ?? idx === 0),
      source: "ai-import",
    };
  });
}
