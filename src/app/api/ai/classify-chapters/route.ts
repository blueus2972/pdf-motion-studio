import { NextResponse } from "next/server";
import type { PdfPageData } from "@/types/studio";
import { parseImportedChaptersFlexible } from "@/lib/chapter-builder";

export const runtime = "nodejs";
export const maxDuration = 60;

function buildClassificationMessages(filename: string, pages: PdfPageData[]) {
  const maxPerPage = pages.length > 60 ? 280 : 420;
  const pageSummaries = pages
    .map((p) => {
      // Preserve more text on early TOC pages (pages 1-5)
      const limit = p.pageNumber <= 5 ? 900 : maxPerPage;
      const snippet = p.text.replace(/\s+/g, " ").trim().slice(0, limit);
      return `[${p.pageNumber}쪽] ${snippet || "(표지/간지/빈 페이지)"}`;
    })
    .join("\n")
    .slice(0, 36000);

  const systemPrompt = [
    "너는 교육·정보 PDF 문서를 짧은 모션 그래픽 영상 시리즈로 기획하는 전문 편집자다.",
    "반드시 유효한 JSON 객체만 출력해야 한다. 설명 문장이나 마크다운 코드블록 외의 텍스트를 덧붙이지 마라.",
  ].join("\n");

  const userPrompt = [
    `문서명: ${filename} (총 ${pages.length}쪽)`,
    "",
    "아래 페이지별 내용을 분석하여, 영상으로 제작하기 좋은 **대단원별 주제 목록**을 JSON으로 정리해 줘.",
    "",
    "## 분류 규칙 (매우 중요)",
    "1) **내용 흐름 기준 묶기**: 같은 주제·개념이 여러 쪽에 이어지면(예: 8~10쪽 '핵심 용어') 절대 쪽마다 쪼개지 말고 하나의 항목(`startPage: 8, endPage: 10`)으로 묶어라.",
    "2) **대단원(group) 계층화**: 자료의 큰 목차·파트(예: 'I·II 개요와 방향', 'III 도입편: 안전하고 체계적인 도입', 'IV 활용편: 학교급별 전·중·후')를 `group`에 일관되게 적어라.",
    "3) **표지·목차·간지·빈 페이지 제외**: 표지, 목차, 파트 구분 간지, 빈 페이지는 항목에서 제외하라.",
    "4) **정확한 PDF 쪽 번호**: `startPage`, `endPage`는 반드시 위 `[N쪽]` 번호와 정확히 일치시켜라. 절대 쪽수를 지어내지 마라.",
    "5) **영상 1편 단위(1~4쪽)**: 한 대단원이 길면 학교급(초·중·고)이나 대상(학생·교사·학부모) 또는 세부 주제 단위로 깔끔하게 세분화해라.",
    "6) **추천 대상(audience)**: 내용에 맞춰 '모두', '교사', '학생', '학부모', '관리자' 중 가장 알맞은 값 1개를 적어라.",
    "",
    "## 출력 JSON 스키마",
    "{",
    '  "chapters": [',
    "    {",
    '      "group": "대단원 이름",',
    '      "title": "짧고 명확한 주제 제목 (18자 내외)",',
    '      "audience": "모두 | 교사 | 학생 | 학부모 | 관리자",',
    '      "startPage": 6,',
    '      "endPage": 7,',
    '      "summary": "이 주제의 핵심 내용 1~2문장 요약",',
    '      "keyPoints": ["핵심 포인트 1", "핵심 포인트 2", "핵심 포인트 3"]',
    "    }",
    "  ]",
    "}",
    "",
    "=== 페이지별 텍스트 ===",
    pageSummaries,
  ].join("\n");

  return { systemPrompt, userPrompt };
}

async function callGemini(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const safeModel =
    params.model.replace(/[^a-zA-Z0-9._-]/g, "") || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": params.apiKey.trim(),
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: params.userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
    error?: { message?: string; status?: string };
  };

  if (!res.ok) {
    if (res.status === 429) {
      throw new Error(
        "Gemini API 요청 한도(429)를 초과했습니다. 잠시 후 다시 시도하거나 Upstage로 전환해 보세요."
      );
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw new Error(
        `Gemini API 인증/요청 오류 (${res.status}): ${data.error?.message || "API 키를 확인해 주세요."}`
      );
    }
    throw new Error(
      `Gemini API 오류 (${res.status}): ${data.error?.message || "응답 실패"}`
    );
  }

  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text || "")
    .join("")
    .trim();

  if (!text) {
    throw new Error("Gemini가 빈 응답을 반환했습니다.");
  }
  return text;
}

async function callUpstage(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const safeModel =
    params.model.replace(/[^a-zA-Z0-9._-]/g, "") || "solar-pro-4";

  const res = await fetch("https://api.upstage.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: safeModel,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: params.systemPrompt },
        { role: "user", content: params.userPrompt },
      ],
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    if (res.status === 429) {
      throw new Error(
        "Upstage API 요청 한도(429)를 초과했습니다. 잠시 후 다시 시도하거나 Gemini로 전환해 보세요."
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `Upstage API 인증 오류 (${res.status}): API 키가 올바른지 확인해 주세요.`
      );
    }
    throw new Error(
      `Upstage API 오류 (${res.status}): ${data.error?.message || "응답 실패"}`
    );
  }

  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error("Upstage가 빈 응답을 반환했습니다.");
  }
  return text;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      provider?: "gemini" | "upstage";
      apiKey?: string;
      model?: string;
      filename?: string;
      pages?: PdfPageData[];
    };

    const provider = body.provider === "upstage" ? "upstage" : "gemini";
    if (!body.apiKey?.trim()) {
      return NextResponse.json(
        {
          error: `${
            provider === "upstage" ? "Upstage" : "Gemini"
          } API 키를 먼저 등록해 주세요.`,
        },
        { status: 400 }
      );
    }

    const pages = Array.isArray(body.pages) ? body.pages : [];
    if (pages.length === 0) {
      return NextResponse.json(
        { error: "분류할 PDF 페이지 텍스트가 없습니다. 먼저 PDF를 업로드해 주세요." },
        { status: 400 }
      );
    }

    const { systemPrompt, userPrompt } = buildClassificationMessages(
      body.filename || "PDF 문서",
      pages
    );

    const model =
      body.model?.trim() ||
      (provider === "upstage" ? "solar-pro-4" : "gemini-2.5-flash");

    const rawJson =
      provider === "upstage"
        ? await callUpstage({
            apiKey: body.apiKey,
            model,
            systemPrompt,
            userPrompt,
          })
        : await callGemini({
            apiKey: body.apiKey,
            model,
            systemPrompt,
            userPrompt,
          });

    const chapters = parseImportedChaptersFlexible(rawJson, pages);

    return NextResponse.json({
      chapters,
      provider,
      model,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "AI 챕터 자동 분류 중 오류가 발생했습니다.",
      },
      { status: 500 }
    );
  }
}
