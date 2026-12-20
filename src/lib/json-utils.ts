export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  const firstBracket = candidate.indexOf("[");
  let start = -1;
  if (firstBrace >= 0 && firstBracket >= 0) {
    start = Math.min(firstBrace, firstBracket);
  } else {
    start = Math.max(firstBrace, firstBracket);
  }
  if (start < 0) {
    throw new Error("JSON 형식을 찾을 수 없습니다.");
  }

  const endChar = candidate[start] === "[" ? "]" : "}";
  const end = candidate.lastIndexOf(endChar);
  if (end <= start) {
    throw new Error("JSON 닫는 괄호가 올바르지 않습니다.");
  }

  return JSON.parse(candidate.slice(start, end + 1));
}
