import crypto from "node:crypto";
import type { ChapterItem, PdfPageData } from "@/types/studio";
import { extractJsonFromText } from "@/lib/json-utils";

export { extractJsonFromText };

interface OutlineEntry {
  title: string;
  pageNumber: number;
}

function cleanLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function summarizeText(text: string): { summary: string; keyPoints: string[] } {
  const lines = text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 6 && !/^\d+$/.test(l));

  const sentences = text
    .replace(/\r?\n/g, " ")
    .split(/(?<=[.!?다요음함])\s+/)
    .map(cleanLine)
    .filter((s) => s.length >= 12 && s.length <= 160);

  const summary =
    sentences.slice(0, 2).join(" ") ||
    lines.slice(0, 2).join(" ").slice(0, 160) ||
    "원문 내용을 확인해 핵심 메시지를 정리하세요.";

  const bulletCandidates = lines
    .filter((l) => /^([•·\-*▪▫▶▷○●①-⑩]|\d+[.)])\s*/.test(l))
    .map((l) => l.replace(/^([•·\-*▪▫▶▷○●①-⑩]|\d+[.)])\s*/, "").trim())
    .filter((l) => l.length >= 6 && l.length <= 120);

  const keyPoints =
    bulletCandidates.length >= 2
      ? bulletCandidates.slice(0, 4)
      : sentences.slice(0, 3).map((s) => (s.length > 90 ? `${s.slice(0, 88)}…` : s));

  return {
    summary: summary.length > 180 ? `${summary.slice(0, 178)}…` : summary,
    keyPoints,
  };
}

function joinPagesText(
  pages: PdfPageData[],
  startPage: number,
  endPage: number
): string {
  return pages
    .filter((p) => p.pageNumber >= startPage && p.pageNumber <= endPage)
    .map((p) => `[p.${p.pageNumber}]\n${p.text}`)
    .join("\n\n")
    .trim();
}

function detectHeadingOnPage(page: PdfPageData): string | null {
  const topLines = page.text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 2 && l.length <= 70)
    .slice(0, 6);

  const headingRegex =
    /^(제\s*\d+\s*[장절편부과]|PART\s*\d+|CHAPTER\s*\d+|Chapter\s*\d+|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\.\s+\S|\d+\s*장[\s.:]|\d+\.\s+[가-힣A-Za-z]|\[?\d{1,2}\]?\s*[가-힣A-Za-z]{2,}|단원\s*\d+)/i;

  for (const line of topLines) {
    if (/^(목차|차례|contents|table of contents)$/i.test(line)) continue;
    if (headingRegex.test(line)) {
      return line;
    }
  }
  return null;
}

export async function parsePdfBuffer(buffer: Buffer): Promise<{
  pageCount: number;
  pages: PdfPageData[];
  chapters: ChapterItem[];
}> {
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

  // Tier 1: Try PDF Outline (Bookmarks)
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

  let chapters: ChapterItem[] = [];

  if (outlineEntries.length >= 2) {
    const sorted = outlineEntries
      .sort((a, b) => a.pageNumber - b.pageNumber)
      .filter(
        (entry, idx, arr) =>
          idx === 0 ||
          entry.pageNumber !== arr[idx - 1].pageNumber ||
          entry.title !== arr[idx - 1].title
      );

    chapters = sorted.map((entry, idx) => {
      const startPage = entry.pageNumber;
      const nextStart = sorted[idx + 1]?.pageNumber;
      const endPage = nextStart
        ? Math.max(startPage, nextStart - 1)
        : pageCount;
      const rawText = joinPagesText(pages, startPage, endPage);
      const { summary, keyPoints } = summarizeText(rawText);
      return {
        id: `ch_${idx + 1}_${crypto.randomBytes(2).toString("hex")}`,
        title: entry.title,
        startPage,
        endPage,
        summary,
        keyPoints,
        rawText,
        selected: idx === 0,
        source: "auto-outline",
      };
    });
  }

  // Tier 2: Heading heuristics
  if (chapters.length === 0) {
    const headingHits: OutlineEntry[] = [];
    for (const p of pages) {
      const heading = detectHeadingOnPage(p);
      if (heading) {
        headingHits.push({ title: heading, pageNumber: p.pageNumber });
      }
    }

    if (headingHits.length >= 2 && headingHits.length <= Math.max(20, pageCount)) {
      chapters = headingHits.map((entry, idx) => {
        const startPage = entry.pageNumber;
        const nextStart = headingHits[idx + 1]?.pageNumber;
        const endPage = nextStart
          ? Math.max(startPage, nextStart - 1)
          : pageCount;
        const rawText = joinPagesText(pages, startPage, endPage);
        const { summary, keyPoints } = summarizeText(rawText);
        return {
          id: `ch_${idx + 1}_${crypto.randomBytes(2).toString("hex")}`,
          title: entry.title,
          startPage,
          endPage,
          summary,
          keyPoints,
          rawText,
          selected: idx === 0,
          source: "auto-heading",
        };
      });
    }
  }

  // Tier 3: Smart chunking by page count
  if (chapters.length === 0) {
    const chunkSize = pageCount <= 8 ? 1 : pageCount <= 24 ? 2 : 4;
    let idx = 0;
    for (let start = 1; start <= pageCount; start += chunkSize) {
      idx += 1;
      const end = Math.min(pageCount, start + chunkSize - 1);
      const rawText = joinPagesText(pages, start, end);
      const firstMeaningful =
        pages[start - 1]?.text
          .split(/\r?\n/)
          .map(cleanLine)
          .find((l) => l.length >= 4 && l.length <= 60 && !/^\d+$/.test(l)) ||
        `섹션 ${idx} (${start}~${end}쪽)`;
      const { summary, keyPoints } = summarizeText(rawText);
      chapters.push({
        id: `ch_${idx}_${crypto.randomBytes(2).toString("hex")}`,
        title: firstMeaningful,
        startPage: start,
        endPage: end,
        summary,
        keyPoints,
        rawText,
        selected: idx === 1,
        source: "auto-chunk",
      });
    }
  }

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
