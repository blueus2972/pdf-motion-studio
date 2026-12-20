import type { ChapterItem, PdfPageData } from "@/types/studio";

export interface OutlineEntry {
  title: string;
  pageNumber: number;
}

function shortId(): string {
  return Math.random().toString(36).slice(2, 6);
}

export function cleanLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

export function summarizeText(text: string): {
  summary: string;
  keyPoints: string[];
} {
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
      : sentences
          .slice(0, 3)
          .map((s) => (s.length > 90 ? `${s.slice(0, 88)}…` : s));

  return {
    summary: summary.length > 180 ? `${summary.slice(0, 178)}…` : summary,
    keyPoints,
  };
}

export function joinPagesText(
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

export function buildChaptersFromPages(
  pages: PdfPageData[],
  outlineEntries: OutlineEntry[] = []
): ChapterItem[] {
  const pageCount = pages.length;
  let chapters: ChapterItem[] = [];

  if (outlineEntries.length >= 2) {
    const sorted = [...outlineEntries]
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
        id: `ch_${idx + 1}_${shortId()}`,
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
          id: `ch_${idx + 1}_${shortId()}`,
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

  if (chapters.length === 0 && pageCount > 0) {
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
        id: `ch_${idx}_${shortId()}`,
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

  return chapters;
}
