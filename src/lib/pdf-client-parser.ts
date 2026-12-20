"use client";

import type { ChapterItem, PdfPageData } from "@/types/studio";
import {
  buildChaptersFromPages,
  cleanLine,
  type OutlineEntry,
} from "@/lib/chapter-builder";

export async function parsePdfInBrowser(file: File): Promise<{
  pageCount: number;
  pages: PdfPageData[];
  chapters: ChapterItem[];
}> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
    isEvalSupported: false,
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
