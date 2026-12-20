import type { ChapterItem, PdfPageData } from "@/types/studio";
import { extractJsonFromText } from "@/lib/json-utils";
import {
  buildChaptersFromPages,
  cleanLine,
  extractOrderedPageWithMetrics,
  parseImportedChaptersFlexible,
  stripRepeatedHeadersFooters,
  type OutlineEntry,
  type PageWithMetrics,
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
  const pagesWithMetrics: PageWithMetrics[] = [];

  for (let i = 1; i <= pageCount; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const { text, lines } = extractOrderedPageWithMetrics(
      textContent.items,
      viewport.height
    );
    pagesWithMetrics.push({
      pageNumber: i,
      text,
      charCount: text.length,
      lines,
    });
  }

  const cleanedWithMetrics = stripRepeatedHeadersFooters(pagesWithMetrics);
  const cleanedPages: PdfPageData[] = cleanedWithMetrics.map(
    ({ pageNumber, text, charCount }) => ({ pageNumber, text, charCount })
  );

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

  const chapters = buildChaptersFromPages(cleanedWithMetrics, outlineEntries);
  await doc.destroy();
  return { pageCount, pages: cleanedPages, chapters };
}

export function parseImportedChapters(
  rawInput: string,
  pages: PdfPageData[]
): ChapterItem[] {
  return parseImportedChaptersFlexible(rawInput, pages);
}
