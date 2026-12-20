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

export interface PageLineMetric {
  text: string;
  fontSize: number;
  y: number;
}

export interface PageWithMetrics extends PdfPageData {
  lines?: PageLineMetric[];
}

function shortId(): string {
  return Math.random().toString(36).slice(2, 6);
}

export function cleanLine(line: string): string {
  return line
    .replace(/[\u0000-\u001F\u007F\uFFFD\uE000-\uF8FF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function guessAudience(title: string, text: string): string {
  const combined = `${title} ${text.slice(0, 300)}`;
  const hasStudent = /학생/.test(title);
  const hasTeacher = /교사|교원|행정|평가|심의|도입|수업 설계/.test(title);
  const hasParent = /학부모|가정/.test(title);
  if (hasStudent && !hasTeacher && !hasParent) return "학생";
  if (hasParent && !hasTeacher && !hasStudent) return "학부모";
  if (hasTeacher && !hasStudent && !hasParent) return "교사";
  if (/교사|학운위|심의/.test(combined) && !/학부모/.test(combined)) {
    return "교사";
  }
  return "모두";
}

/**
 * Extracts readable lines with font size & Y coordinate from pdf.js text items:
 * - Filters rotated vertical sidebar tabs
 * - Filters bottom running footer band
 * - Sorts top-to-bottom (descending Y), left-to-right (ascending X)
 */
export function extractOrderedPageWithMetrics(
  items: unknown[],
  pageHeight = 842
): { text: string; lines: PageLineMetric[] } {
  const positioned: Array<{
    x: number;
    y: number;
    fontSize: number;
    str: string;
  }> = [];

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== "object" || !("str" in rawItem)) continue;
    const item = rawItem as RawPdfTextItem;
    const cleaned = cleanLine(item.str || "");
    if (!cleaned) continue;

    const tr = Array.isArray(item.transform) ? item.transform : null;
    if (tr && tr.length >= 6) {
      // Skip vertically rotated sidebar tabs
      if (Math.abs(tr[1]) > 0.6 || Math.abs(tr[2]) > 0.6) {
        continue;
      }
      const x = tr[4];
      const y = tr[5];
      const fontSize = Math.round(Math.hypot(tr[0], tr[1]) * 10) / 10 || 10;
      if (pageHeight > 200 && y < 44) {
        continue;
      }
      positioned.push({ x, y, fontSize, str: cleaned });
    } else {
      positioned.push({ x: 0, y: 0, fontSize: 10, str: cleaned });
    }
  }

  positioned.sort((a, b) => {
    if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
    return a.x - b.x;
  });

  const grouped: Array<{
    y: number;
    maxFontSize: number;
    parts: Array<{ x: number; str: string }>;
  }> = [];

  for (const token of positioned) {
    const last = grouped[grouped.length - 1];
    if (last && Math.abs(last.y - token.y) <= 4.5) {
      last.parts.push({ x: token.x, str: token.str });
      if (token.fontSize > last.maxFontSize) last.maxFontSize = token.fontSize;
    } else {
      grouped.push({
        y: token.y,
        maxFontSize: token.fontSize,
        parts: [{ x: token.x, str: token.str }],
      });
    }
  }

  const lines: PageLineMetric[] = grouped
    .map((line) => {
      line.parts.sort((a, b) => a.x - b.x);
      return {
        text: cleanLine(line.parts.map((p) => p.str).join(" ")),
        fontSize: line.maxFontSize,
        y: line.y,
      };
    })
    .filter((l) => Boolean(l.text));

  return {
    text: lines.map((l) => l.text).join("\n").trim(),
    lines,
  };
}

export function extractOrderedPageText(
  items: unknown[],
  pageHeight = 842
): string {
  return extractOrderedPageWithMetrics(items, pageHeight).text;
}

export function stripRepeatedHeadersFooters<T extends PdfPageData>(
  pages: T[]
): T[] {
  if (pages.length < 4) return pages;

  const freq = new Map<string, number>();
  for (const p of pages) {
    const lines = p.text.split(/\r?\n/).map(cleanLine).filter(Boolean);
    const edgeLines = new Set([...lines.slice(0, 2), ...lines.slice(-2)]);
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
    const filteredLines = p.text.split(/\r?\n/).filter((rawLine) => {
      const norm = cleanLine(rawLine).replace(/^\d+\s+|\s+\d+$/g, "").trim();
      return !noise.has(norm);
    });
    const text = filteredLines.join("\n").trim();
    const withMetrics = p as PageWithMetrics;
    return {
      ...p,
      text,
      charCount: text.length,
      ...(withMetrics.lines
        ? {
            lines: withMetrics.lines.filter((l) => {
              const norm = cleanLine(l.text)
                .replace(/^\d+\s+|\s+\d+$/g, "")
                .trim();
              return !noise.has(norm);
            }),
          }
        : {}),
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

function isDividerOrBlankPage(page: PdfPageData | undefined): boolean {
  if (!page) return true;
  if (page.charCount < 28) return true;
  const lines = page.text.split(/\r?\n/).map(cleanLine).filter(Boolean);
  return lines.length <= 5 && page.charCount < 110;
}

function trimEndPage(
  pages: PdfPageData[],
  startPage: number,
  rawEndPage: number
): number {
  let end = rawEndPage;
  while (end > startPage && isDividerOrBlankPage(pages[end - 1])) {
    end -= 1;
  }
  return end;
}

/**
 * Tier 1.5: Parses printed Table of Contents (목차 / CONTENTS) pages automatically.
 */
function parsePrintedTocChapters(pages: PdfPageData[]): ChapterItem[] {
  const maxScan = Math.min(pages.length, 10);
  let tocStartIdx = -1;

  for (let i = 0; i < maxScan; i++) {
    const t = pages[i].text;
    if (/(?:^|\n)\s*(?:목\s*차|차\s*례|CONTENTS|Table of Contents)\b/i.test(t)) {
      tocStartIdx = i;
      break;
    }
  }
  if (tocStartIdx < 0) return [];

  interface TocRow {
    title: string;
    pageNumber: number;
    isGroup: boolean;
  }

  const rows: TocRow[] = [];
  const tocPageIndices: number[] = [tocStartIdx];
  if (tocStartIdx + 1 < maxScan) {
    // Check if the next page continues TOC rows
    const nextMatches = pages[tocStartIdx + 1].text
      .split(/\r?\n/)
      .filter((l) => /\s+\d{1,3}\s*$/.test(cleanLine(l))).length;
    if (nextMatches >= 2) {
      tocPageIndices.push(tocStartIdx + 1);
    }
  }

  for (const pIdx of tocPageIndices) {
    const lines = pages[pIdx].text
      .split(/\r?\n/)
      .map(cleanLine)
      .filter(Boolean);

    for (const rawLine of lines) {
      if (/^(목\s*차|차\s*례|contents|table of contents)$/i.test(rawLine)) {
        continue;
      }
      // Match "Title ..... 23" or "1. 추진 배경 및 필요성 6"
      const m = rawLine.match(/^(.+?)\s*[·.…\-_]*\s+(\d{1,3})$/);
      if (!m) continue;

      let title = cleanLine(m[1]).replace(/[·.…]+$/, "").trim();
      const pageNum = Number.parseInt(m[2], 10);

      // Validate page number is within document and after TOC pages
      if (
        !Number.isFinite(pageNum) ||
        pageNum <= pIdx + 1 ||
        pageNum > pages.length
      ) {
        continue;
      }
      if (title.length < 2 || title.length > 64) continue;

      // Determine if this row is a major part/group divider
      const startsWithRoman =
        /^(?:[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+|I{1,3}|IV|V|VI{0,3}|PART\s*\d+|제\s*\d+\s*[장편부])(?:\.|\s|$)/i.test(
          title
        );
      const startsWithSubNum = /^\d{1,2}\s*[.)]/.test(title);
      const pointsToDivider = isDividerOrBlankPage(pages[pageNum - 1]);
      const isGroup =
        (startsWithRoman && !startsWithSubNum) ||
        (!startsWithSubNum && pointsToDivider);

      // Strip leading redundant Roman numeral only if keeping readable title
      title = title.replace(/^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+)\s+/, "$1. ");

      rows.push({ title, pageNumber: pageNum, isGroup });
    }
  }

  // Filter out non-monotonic noise
  const monotonic: TocRow[] = [];
  for (const row of rows) {
    const prev = monotonic[monotonic.length - 1];
    if (!prev || row.pageNumber >= prev.pageNumber) {
      monotonic.push(row);
    }
  }

  const contentRows = monotonic.filter((r) => !r.isGroup);
  if (contentRows.length < 3) return [];

  // Map each non-group row with its active group and exact page range
  const chapters: ChapterItem[] = [];
  let currentGroup = "전체 내용";

  for (let i = 0; i < monotonic.length; i++) {
    const row = monotonic[i];
    if (row.isGroup) {
      currentGroup = row.title;
      continue;
    }

    const startPage = row.pageNumber;
    const nextRow = monotonic[i + 1];
    const rawEnd = nextRow
      ? Math.max(startPage, nextRow.pageNumber - 1)
      : pages.length;
    const endPage = trimEndPage(pages, startPage, rawEnd);

    const rawText = joinPagesText(pages, startPage, endPage);
    const { summary, keyPoints } = summarizeText(rawText);
    const cleanTitle = row.title.replace(/^\d{1,2}\.\s*/, "").trim();

    chapters.push({
      id: `ch_toc_${chapters.length + 1}_${shortId()}`,
      group: currentGroup,
      title: cleanTitle || row.title,
      audience: guessAudience(cleanTitle, rawText),
      startPage,
      endPage,
      summary,
      keyPoints,
      rawText,
      selected: chapters.length === 0,
      source: "auto-outline",
    });
  }

  return chapters;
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

function computeMedianBodyFontSize(pages: PageWithMetrics[]): number {
  const sizes: number[] = [];
  for (const p of pages) {
    for (const l of p.lines || []) {
      if (l.text.length >= 18 && l.fontSize >= 7 && l.fontSize <= 24) {
        sizes.push(l.fontSize);
      }
    }
  }
  if (sizes.length === 0) return 11;
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)];
}

function detectHeadingOnPage(
  page: PageWithMetrics,
  bodyFontSize: number
): string | null {
  // Prefer font-size-aware detection when metrics exist
  if (page.lines && page.lines.length > 0) {
    const topMetricLines = page.lines.slice(0, 4);
    const largeHeading = topMetricLines.find(
      (l) =>
        l.fontSize >= bodyFontSize * 1.28 &&
        l.text.length >= 3 &&
        l.text.length <= 54 &&
        !/^(목차|차례|contents)$/i.test(l.text)
    );
    if (largeHeading) return largeHeading.text;
  }

  const topLines = page.text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 2 && l.length <= 56)
    .slice(0, 3);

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
    if (numberedItemsOnPage <= 2 && /^\d{1,2}\s+[가-힣A-Za-z]{2,}/.test(line)) {
      return line;
    }
  }
  return null;
}

export function buildChaptersFromPages(
  rawPages: PageWithMetrics[],
  outlineEntries: OutlineEntry[] = []
): ChapterItem[] {
  const pages = stripRepeatedHeadersFooters(rawPages);
  const pageCount = pages.length;
  let chapters: ChapterItem[] = [];

  // Tier 1: PDF Outline (Bookmarks)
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
      const rawEnd = nextStart
        ? Math.max(startPage, nextStart - 1)
        : pageCount;
      const endPage = trimEndPage(pages, startPage, rawEnd);
      const rawText = joinPagesText(pages, startPage, endPage);
      const { summary, keyPoints } = summarizeText(rawText);
      return {
        id: `ch_${idx + 1}_${shortId()}`,
        group: "PDF 목차 기준",
        title: entry.title,
        audience: guessAudience(entry.title, rawText),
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

  // Tier 1.5: Printed TOC (목차 / CONTENTS) pages
  if (chapters.length === 0) {
    chapters = parsePrintedTocChapters(pages);
  }

  // Tier 2: Font-size & Heading heuristics
  if (chapters.length === 0) {
    const bodyFontSize = computeMedianBodyFontSize(pages);
    let currentGroup = "전체 내용";
    const headingHits: Array<OutlineEntry & { group: string }> = [];

    for (const p of pages) {
      if (isDividerOrBlankPage(p)) {
        const partDivider = detectMajorPartDivider(p);
        if (partDivider) currentGroup = partDivider;
        continue;
      }
      const heading = detectHeadingOnPage(p, bodyFontSize);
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
        const rawEnd = nextStart
          ? Math.max(startPage, nextStart - 1)
          : pageCount;
        const endPage = trimEndPage(pages, startPage, rawEnd);
        const rawText = joinPagesText(pages, startPage, endPage);
        const { summary, keyPoints } = summarizeText(rawText);
        return {
          id: `ch_${idx + 1}_${shortId()}`,
          group: entry.group,
          title: entry.title,
          audience: guessAudience(entry.title, rawText),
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

  // Tier 3: Smart page chunking fallback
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
        audience: guessAudience(firstMeaningful, rawText),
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
      audience: String(
        item.audience || item.target || guessAudience(String(item.title || ""), rawText)
      ).trim(),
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
