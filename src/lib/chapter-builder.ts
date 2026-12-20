import type { ChapterItem, PdfPageData } from "@/types/studio";
import { extractJsonFromText } from "@/lib/json-utils";

export interface OutlineEntry {
  title: string;
  pageNumber: number;
}

export interface RawPdfTextItem {
  str: string;
  hasEOL?: boolean;
  transform?: number[];
}

function shortId(): string {
  return Math.random().toString(36).slice(2, 6);
}

export function cleanLine(line: string): string {
  return line
    // Remove control chars, replacement chars, Private Use Area glyph noise
    .replace(/[\u0000-\u001F\u007F\uFFFD\uE000-\uF8FF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts readable lines from pdf.js text items:
 * - Filters out rotated vertical sidebar tabs (|transform[1]| > 0.5)
 * - Sorts items top-to-bottom (descending Y), then left-to-right (ascending X)
 *   so bottom running footers never jump to the top of the page.
 */
export function extractOrderedPageText(
  items: unknown[],
  pageHeight = 842
): string {
  const positioned: Array<{ x: number; y: number; str: string }> = [];

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== "object" || !("str" in rawItem)) continue;
    const item = rawItem as RawPdfTextItem;
    const cleaned = cleanLine(item.str || "");
    if (!cleaned) continue;

    const tr = Array.isArray(item.transform) ? item.transform : null;
    if (tr && tr.length >= 6) {
      // Skip vertically rotated sidebar tabs (skew/rotation component != 0)
      if (Math.abs(tr[1]) > 0.6 || Math.abs(tr[2]) > 0.6) {
        continue;
      }
      const x = tr[4];
      const y = tr[5];
      // Skip very bottom running footer band (e.g. bottom 42pt page number & title)
      if (pageHeight > 200 && y < 44) {
        continue;
      }
      positioned.push({ x, y, str: cleaned });
    } else {
      positioned.push({ x: 0, y: 0, str: cleaned });
    }
  }

  // Group into horizontal lines by Y proximity (within 4.5pt)
  positioned.sort((a, b) => {
    if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: Array<{ y: number; parts: Array<{ x: number; str: string }> }> = [];
  for (const token of positioned) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - token.y) <= 4.5) {
      last.parts.push({ x: token.x, str: token.str });
    } else {
      lines.push({ y: token.y, parts: [{ x: token.x, str: token.str }] });
    }
  }

  return lines
    .map((line) => {
      line.parts.sort((a, b) => a.x - b.x);
      return cleanLine(line.parts.map((p) => p.str).join(" "));
    })
    .filter(Boolean)
    .join("\n")
    .trim();
}

/**
 * Strips repeated running headers/footers that appear identically on >=30% of pages.
 */
export function stripRepeatedHeadersFooters(pages: PdfPageData[]): PdfPageData[] {
  if (pages.length < 4) return pages;

  const freq = new Map<string, number>();
  for (const p of pages) {
    const lines = p.text.split(/\r?\n/).map(cleanLine).filter(Boolean);
    const edgeLines = new Set([
      ...lines.slice(0, 2),
      ...lines.slice(-2),
    ]);
    for (const line of edgeLines) {
      const normalized = line.replace(/^\d+\s+|\s+\d+$/g, "").trim();
      if (normalized.length >= 4 && normalized.length <= 60) {
        freq.set(normalized, (freq.get(normalized) || 0) + 1);
      }
    }
  }

  const threshold = Math.max(3, Math.floor(pages.length * 0.25));
  const noise = new Set<string>();
  for (const [text, count] of freq.entries()) {
    if (count >= threshold) noise.add(text);
  }

  if (noise.size === 0) return pages;

  return pages.map((p) => {
    const filtered = p.text
      .split(/\r?\n/)
      .filter((rawLine) => {
        const norm = cleanLine(rawLine).replace(/^\d+\s+|\s+\d+$/g, "").trim();
        return !noise.has(norm);
      })
      .join("\n")
      .trim();
    return {
      ...p,
      text: filtered,
      charCount: filtered.length,
    };
  });
}

export function summarizeText(text: string): {
  summary: string;
  keyPoints: string[];
} {
  const cleanedText = text.replace(/\[p\.\d+\]\s*/g, "");
  const lines = cleanedText
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 6 && !/^\d+$/.test(l));

  const sentences = cleanedText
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

function detectMajorPartDivider(page: PdfPageData): string | null {
  const lines = page.text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 1 && l.length <= 48);

  if (lines.length === 0 || lines.length > 6 || page.charCount > 160) {
    return null;
  }

  const joined = lines.join(" ");
  if (
    /^(?:[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+|I{1,3}|IV|V|VI{0,3}|PART\s*\d+|제\s*\d+\s*[장편부])\b/i.test(
      joined
    )
  ) {
    return joined;
  }
  return null;
}

function detectHeadingOnPage(page: PdfPageData): string | null {
  const topLines = page.text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 2 && l.length <= 56)
    .slice(0, 3);

  // Only match strong section headings near the very top; avoid numbered term lists like "1 인공지능" when "2 에듀테크" is also on the same page
  const allLines = page.text.split(/\r?\n/).map(cleanLine);
  const numberedItemsOnPage = allLines.filter((l) =>
    /^\d{1,2}\s+[가-힣A-Za-z]/.test(l)
  ).length;

  const strongHeadingRegex =
    /^(제\s*\d+\s*[장절편부과]|PART\s*\d+|CHAPTER\s*\d+|Chapter\s*\d+|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\.\s+\S|\d+\s*장[\s.:]|단원\s*\d+|0?\d\.\s+[가-힣A-Za-z]{2,})/i;

  for (const line of topLines) {
    if (/^(목차|차례|contents|table of contents)$/i.test(line)) continue;
    if (strongHeadingRegex.test(line)) {
      return line;
    }
    // Single top numbered section title (e.g., "3 핵심 용어 정의") only if page isn't a multi-item numbered list
    if (numberedItemsOnPage <= 2 && /^\d{1,2}\s+[가-힣A-Za-z]{2,}/.test(line)) {
      return line;
    }
  }
  return null;
}

export function buildChaptersFromPages(
  rawPages: PdfPageData[],
  outlineEntries: OutlineEntry[] = []
): ChapterItem[] {
  const pages = stripRepeatedHeadersFooters(rawPages);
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
        group: "PDF 목차 기준",
        title: entry.title,
        audience: "모두",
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
    let currentGroup = "전체 내용";
    const headingHits: Array<OutlineEntry & { group: string }> = [];

    for (const p of pages) {
      const partDivider = detectMajorPartDivider(p);
      if (partDivider) {
        currentGroup = partDivider;
        continue;
      }
      const heading = detectHeadingOnPage(p);
      if (heading) {
        headingHits.push({
          title: heading,
          pageNumber: p.pageNumber,
          group: currentGroup,
        });
      }
    }

    if (headingHits.length >= 2 && headingHits.length <= Math.max(45, pageCount)) {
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
          group: entry.group,
          title: entry.title,
          audience: "모두",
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
          .find((l) => l.length >= 4 && l.length <= 52 && !/^\d+$/.test(l)) ||
        `섹션 ${idx} (${start}~${end}쪽)`;
      const { summary, keyPoints } = summarizeText(rawText);
      chapters.push({
        id: `ch_${idx}_${shortId()}`,
        group: "페이지 묶음",
        title: firstMeaningful,
        audience: "모두",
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


export function parseImportedChaptersFlexible(
  rawInput: string,
  pages: PdfPageData[]
): ChapterItem[] {
  const parsed = extractJsonFromText(rawInput) as
    | {
        chapters?: Array<Record<string, unknown>>;
        groups?: Array<{
          group?: string;
          title?: string;
          items?: Array<Record<string, unknown>>;
          chapters?: Array<Record<string, unknown>>;
        }>;
      }
    | Array<Record<string, unknown>>;

  let list: Array<Record<string, unknown>> = [];

  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (Array.isArray(parsed?.chapters)) {
    list = parsed.chapters;
  } else if (Array.isArray(parsed?.groups)) {
    for (const g of parsed.groups) {
      const groupName = String(g.group || g.title || "전체 챕터").trim();
      const children = g.items || g.chapters || [];
      for (const child of children) {
        list.push({ ...child, group: child.group || groupName });
      }
    }
  }

  if (list.length === 0) {
    throw new Error(
      "chapters 배열을 찾을 수 없습니다. AI가 출력한 JSON 코드블록 전체를 붙여넣어 주세요."
    );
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

    const autoSum = summarizeText(rawText);
    const keyPoints = Array.isArray(item.keyPoints ?? item.key_points)
      ? ((item.keyPoints ?? item.key_points) as unknown[])
          .map((k) => String(k).trim())
          .filter(Boolean)
      : autoSum.keyPoints;

    return {
      id: `ch_ai_${idx + 1}_${shortId()}`,
      group: String(
        item.group || item.part || item.section || item.category || "전체 챕터"
      ).trim(),
      title: String(item.title || `주제 ${idx + 1}`).trim(),
      audience: String(item.audience || item.target || "모두").trim(),
      startPage,
      endPage,
      summary: String(item.summary || autoSum.summary).trim(),
      keyPoints,
      rawText,
      selected: Boolean(item.selected ?? idx === 0),
      source: "ai-import",
    };
  });
}
