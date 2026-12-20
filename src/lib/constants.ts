import type { StyleConfig, WebAppConfig, VerificationRecord } from "@/types/studio";

export interface PalettePreset {
  id: string;
  name: string;
  description: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
}

export const PALETTE_PRESETS: PalettePreset[] = [
  {
    id: "editorial-ivory",
    name: "에디토리얼 아이보리",
    description: "종이 질감의 따뜻한 밝은 배경과 깊은 남색·코랄 강조",
    bg: "#F8F6F1",
    surface: "#FFFFFF",
    text: "#182230",
    muted: "#5A6577",
    accent: "#D94F30",
    accentSoft: "#FCE8E3",
  },
  {
    id: "classroom-mint",
    name: "교실 민트 & 네이비",
    description: "산뜻한 에메랄드와 안정감 있는 딥 블루 조합",
    bg: "#F2F8F6",
    surface: "#FFFFFF",
    text: "#102A43",
    muted: "#486581",
    accent: "#0E9F6E",
    accentSoft: "#DEF7EC",
  },
  {
    id: "midnight-cinema",
    name: "미드나잇 시네마",
    description: "강렬한 집중감을 주는 다크 슬레이트와 골드 포인트",
    bg: "#0F172A",
    surface: "#1E293B",
    text: "#F8FAFC",
    muted: "#94A3B8",
    accent: "#F59E0B",
    accentSoft: "#3B2F14",
  },
  {
    id: "sunlight-studio",
    name: "햇살 노랑 & 잉크",
    description: "초등·학생 대상에 잘 어울리는 밝은 옐로와 또렷한 먹색",
    bg: "#FFFDF5",
    surface: "#FFFFFF",
    text: "#1C1917",
    muted: "#57534E",
    accent: "#EA580C",
    accentSoft: "#FFEDD5",
  },
  {
    id: "cobalt-report",
    name: "코발트 리포트",
    description: "교직원·연수·정책 안내에 적합한 신뢰감 있는 블루",
    bg: "#F3F6FC",
    surface: "#FFFFFF",
    text: "#0F1D3A",
    muted: "#4B5D7E",
    accent: "#2563EB",
    accentSoft: "#DBEAFE",
  },
  {
    id: "botanical-sage",
    name: "보태니컬 세이지",
    description: "눈이 편안한 올리브·세이지 그린과 테라코타 강조",
    bg: "#F4F6F0",
    surface: "#FFFFFF",
    text: "#1E2A22",
    muted: "#536358",
    accent: "#B45309",
    accentSoft: "#FEF3C7",
  },
];

export interface FontComboPreset {
  id: string;
  name: string;
  description: string;
  headingFamily: string;
  bodyFamily: string;
  googleFontsHref: string;
}

export const FONT_COMBO_PRESETS: FontComboPreset[] = [
  {
    id: "pretendard-clean",
    name: "고딕 정돈형 (Noto Sans KR)",
    description: "가독성이 가장 안정적인 기본 산세리프 조합",
    headingFamily: "'Noto Sans KR', 'Malgun Gothic', sans-serif",
    bodyFamily: "'Noto Sans KR', 'Malgun Gothic', sans-serif",
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;600;800;900&display=swap",
  },
  {
    id: "editorial-serif",
    name: "에디토리얼 명조 (Noto Serif KR + Sans)",
    description: "제목은 품격 있는 명조, 본문은 깔끔한 고딕",
    headingFamily: "'Noto Serif KR', serif",
    bodyFamily: "'Noto Sans KR', sans-serif",
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;600;700&family=Noto+Serif+KR:wght@700;900&display=swap",
  },
  {
    id: "friendly-jua",
    name: "친근한 둥근체 (Jua + Noto Sans KR)",
    description: "초등·학생 안내 영상에 잘 어울리는 부드러운 제목체",
    headingFamily: "'Jua', 'Noto Sans KR', sans-serif",
    bodyFamily: "'Noto Sans KR', sans-serif",
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Jua&family=Noto+Sans+KR:wght@400;600;700&display=swap",
  },
  {
    id: "bold-blackhan",
    name: "임팩트 타이틀 (Black Han Sans + Gowun Dodum)",
    description: "핵심 키워드가 강하게 꽂히는 모션 그래픽용 조합",
    headingFamily: "'Black Han Sans', 'Noto Sans KR', sans-serif",
    bodyFamily: "'Gowun Dodum', 'Noto Sans KR', sans-serif",
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Gowun+Dodum&display=swap",
  },
  {
    id: "story-gowun",
    name: "이야기 책 느낌 (Gowun Batang + Dodum)",
    description: "차분한 설명과 인문·생활지도 자료에 어울리는 조합",
    headingFamily: "'Gowun Batang', serif",
    bodyFamily: "'Gowun Dodum', sans-serif",
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@700&family=Gowun+Dodum&display=swap",
  },
];

export const AUDIENCE_OPTIONS = [
  "초등학생",
  "중학생",
  "고등학생",
  "학부모",
  "교직원",
  "일반 대중 / 모두",
];

export const VISUAL_STYLE_OPTIONS = [
  "글자와 도형 중심 모션",
  "잉크 드로잉 일러스트",
  "플랫 캐릭터 일러스트",
  "아이콘과 정보 카드",
  "화면 목업(스크린 워크스루)",
  "스크랩북 사진 콜라주",
  "포스터 그래픽 콜라주",
  "흑백 Y2K 매거진 콜라주",
];

export const ILLUSTRATION_STYLE_OPTIONS = [
  "굵은 잉크 선화 + 단색 포인트",
  "종이 오리기(페이퍼 컷)",
  "크레용 / 색연필 손그림",
  "클레이 / 3D 미니어처",
  "고무 도장 / 판화 질감",
  "미니멀 벡터 플랫",
];

export const TEXT_ENTRANCE_OPTIONS = [
  { id: "line-up", label: "줄별 부드럽게 올라오기" },
  { id: "word-pop", label: "낱말별 리듬 있게 등장" },
  { id: "typewriter", label: "타자기처럼 차례로 쓰기" },
  { id: "reveal-mask", label: "마스크가 열리며 나타나기" },
];

export const EMPHASIS_OPTIONS = [
  { id: "highlighter", label: "형광펜 밑줄 강조" },
  { id: "scale-pop", label: "핵심어 크게 튀어나오기" },
  { id: "underline", label: "굵은 밑줄 그리기" },
  { id: "stamp", label: "도장처럼 찍히기" },
];

export const COMPOSITION_OPTIONS = [
  "문제 제기 → 해결책",
  "핵심 규칙 3~4가지 반복",
  "단계별 절차 안내 (1-2-3)",
  "오해 vs 사실 비교",
  "질문과 답변 (Q&A)",
  "사례 이야기 → 핵심 원칙",
  "체크리스트 점검형",
  "개념 연결 맵",
];

export const TRANSITION_OPTIONS = [
  { id: "fade-slide", label: "부드러운 슬라이드 페이드" },
  { id: "zoom-push", label: "줌인 전환" },
  { id: "circle-wipe", label: "원형 확장 전환" },
  { id: "diagonal-cut", label: "대각선 분할 전환" },
  { id: "card-flip", label: "카드 넘기기" },
];

export const USAGE_CONTEXT_OPTIONS = [
  "스마트폰 링크 공유 (가정통신문·메신저)",
  "교실 대형 화면 상영 (수업·연수)",
  "학생 개별 태블릿 학습",
  "학교·기관 누리집 게시",
  "자동 반복 상영 (전시·복도 TV)",
];

export const ENDING_ACTION_OPTIONS = [
  "핵심 실천 한 가지 고르기",
  "함께 이야기할 질문 던지기",
  "짧은 확인 퀴즈 풀기",
  "별도 활동 없이 마무리",
];

export const DEFAULT_STYLE_CONFIG: StyleConfig = {
  audience: "초등학생",
  protagonist: "연필 요정",
  visualStyle: "글자와 도형 중심 모션",
  illustrationStyle: "굵은 잉크 선화 + 단색 포인트",
  paletteId: "editorial-ivory",
  customPalette: "",
  fontComboId: "pretendard-clean",
  customFont: "",
  textEntrance: "line-up",
  emphasis: "highlighter",
  composition: "핵심 규칙 3~4가지 반복",
  transition: "fade-slide",
  aspectRatio: "16:9",
  mood: "명쾌하고 친근하며 리듬감 있는 분위기",
  borrowedRule: "한 화면에는 핵심 문장 1개와 강조 낱말 1~2개만 크게 배치한다",
  schoolName: "",
  schoolYear: "2026",
  semester: "1학기",
  targetDurationSec: 60,
};

export const DEFAULT_WEBAPP_CONFIG: WebAppConfig = {
  cinemaTitle: "우리 자료 모션 상영관",
  subtitle: "PDF 핵심 내용을 짧은 모션 그래픽 영상으로 살펴봅니다.",
  usageContext: USAGE_CONTEXT_OPTIONS[0],
  endingAction: ENDING_ACTION_OPTIONS[0],
  endingHeading: "오늘 기억할 한 가지",
  endingPrompt: "영상을 보고 바로 실천해 보고 싶은 항목을 골라 보세요.",
  practiceChoices: [
    "핵심 원칙을 내 말로 한 문장 정리해 보기",
    "출처와 근거를 꼭 확인하고 활용하기",
    "주변 사람과 오늘 본 내용을 공유하기",
  ],
  quizItems: [],
  showMp4Player: true,
  showHtmlPlayer: true,
  showSummary: true,
  showTranscript: true,
  attribution: "원본 PDF 자료 기반 제작",
  aiDisclosure:
    "본 콘텐츠의 대본 초안, 시각 자료 및 웹 구성에는 생성형 AI 도구가 활용되었으며, 제작자가 원문과 사실 관계를 검토했습니다.",
};

export const VERIFICATION_CHECKLIST = [
  {
    id: "exact-wording",
    label: "원문 핵심 용어·숫자·쪽수·학년 표기가 PDF 원본과 일치한다",
  },
  {
    id: "no-distortion",
    label: "줄이거나 풀어쓴 표현이 원문의 취지를 왜곡하지 않았다",
  },
  {
    id: "clear-message",
    label: "영상을 다 보고 나면 처음 정한 핵심 메시지 1개가 또렷이 남는다",
  },
  {
    id: "readability",
    label: "글자 크기와 대비가 충분해 스마트폰·교실 화면에서도 잘 읽힌다",
  },
  {
    id: "audio-sync",
    label: "소리를 켜고 끝까지 재생했을 때 음성과 화면 전환 타이밍이 맞는다",
  },
  {
    id: "no-overlap",
    label: "장면 전환 시 글자 겹침, 화면 잘림, 강조 낱말 조기 출현이 없다",
  },
  {
    id: "mobile-playback",
    label: "모바일(아이폰 포함)에서도 재생 버튼과 소리가 정상 동작한다",
  },
  {
    id: "copyright-privacy",
    label: "저작권 문제 소지가 있는 사진·캐릭터나 개인정보가 포함되지 않았다",
  },
  {
    id: "ai-disclosure",
    label: "출처 표기와 생성형 AI 활용 고지가 적절히 들어가 있다",
  },
];

export const DEFAULT_VERIFICATION: VerificationRecord = {
  checks: {},
  correctedNote: "",
  remainingNote: "",
  aiUsageNote: DEFAULT_WEBAPP_CONFIG.aiDisclosure,
};

export interface TroubleshootingItem {
  id: number;
  symptom: string;
  reason: string;
  fixPrompt: string;
}

export const TROUBLESHOOTING_ITEMS: TroubleshootingItem[] = [
  {
    id: 1,
    symptom: "화면 전환이 목소리보다 너무 빠르거나 느리다",
    reason: "각 장면의 지속 시간이 실제 음성 길이에 맞춰지지 않았기 때문입니다.",
    fixPrompt:
      "각 장면의 지속 시간(durationSec)을 내가 제공한 실제 음성 파일 길이와 문단 글자 수 비율에 맞춰 정확히 재계산해 줘. 전체 장면 시간의 합이 음성 총 길이와 오차 0.5초 이내가 되게 수정해 줘.",
  },
  {
    id: 2,
    symptom: "한 화면에 글자가 너무 많아서 읽기 어렵다",
    reason: "내레이션 전체를 자막처럼 화면에 그대로 넣었기 때문입니다.",
    fixPrompt:
      "화면의 텍스트는 내레이션 전문이 아니라 '핵심 키워드 + 짧은 1줄 요약(18자 이내)'만 남기고, 나머지 설명은 목소리에 맡겨 줘. 여백을 최소 30% 이상 확보해 줘.",
  },
  {
    id: 3,
    symptom: "강조 낱말이 문장보다 먼저 튀어나오거나 위치가 어긋난다",
    reason: "애니메이션 딜레이와 기본 텍스트 투명도(opacity) 초기값이 어긋났기 때문입니다.",
    fixPrompt:
      "모든 장면 요소는 진입 전 opacity: 0 상태에서 시작하고, 본문 문장이 먼저 표시된 뒤 0.25초 후에 강조 효과(형광펜/밑줄/확대)가 실행되도록 애니메이션 타이밍을 정리해 줘.",
  },
  {
    id: 4,
    symptom: "스마트폰 세로 화면에서 글자나 카드가 잘린다",
    reason: "고정 px 크기와 overflow: hidden이 작은 뷰포트를 고려하지 않았기 때문입니다.",
    fixPrompt:
      "반응형 clamp() 글꼴 크기와 비율 유지 컨테이너(aspect-ratio + transform scale 또는 유연한 flex 레이아웃)를 적용해서 375px 폭의 스마트폰에서도 글자와 그림이 절대 잘리지 않게 고쳐 줘.",
  },
  {
    id: 5,
    symptom: "아이폰 사파리에서 자동 재생 시 소리가 안 난다",
    reason: "모바일 브라우저는 사용자의 직접 클릭 없이는 오디오 재생을 차단합니다.",
    fixPrompt:
      "첫 화면에 명확한 '소리 켜고 재생하기' 시작 오버레이 버튼을 두고, 사용자가 버튼을 클릭하는 이벤트 안에서 audio.play()와 애니메이션 타임라인을 동시에 시작하도록 수정해 줘.",
  },
  {
    id: 6,
    symptom: "배경음악(BGM)이 목소리를 덮어 버린다",
    reason: "BGM 볼륨이 기본 1.0으로 재생되고 있기 때문입니다.",
    fixPrompt:
      "내레이션 음성이 재생되는 동안 BGM 볼륨은 0.14~0.18 수준으로 낮추고, 영상 마지막 2초 동안 자연스럽게 페이드아웃되도록 오디오 제어를 수정해 줘.",
  },
  {
    id: 7,
    symptom: "장면마다 분위기와 스타일이 들쑥날쑥하다",
    reason: "이미지 프롬프트에 공통 화풍·색상·주인공 지침이 고정되지 않았기 때문입니다.",
    fixPrompt:
      "모든 장면 이미지 프롬프트에 동일한 화풍, 동일한 색상 팔레트, 동일한 주인공 외형 설명, '텍스트 삽입 금지(no text, no letters)' 규칙을 공통 접두어로 통일해서 다시 작성해 줘.",
  },
  {
    id: 8,
    symptom: "AI가 만든 그림 안에 이상한 한글/영어가 깨져서 들어간다",
    reason: "이미지 생성 모델이 텍스트를 직접 그리려 했기 때문입니다.",
    fixPrompt:
      "모든 이미지 프롬프트에서 글자·표지판·말풍선 묘사를 제거하고 'no text, no typography, no watermark, clean illustration only'를 명시해 줘. 텍스트는 영상 HTML 레이어에서만 표시할 거야.",
  },
  {
    id: 9,
    symptom: "핵심 낱말이 본문에 묻혀 기억에 남지 않는다",
    reason: "제목·핵심어·보조 설명의 크기 위계가 약하기 때문입니다.",
    fixPrompt:
      "각 장면에서 가장 중요한 핵심 낱말 1~2개만 본문 대비 1.8배 이상 크게 키우고, 팔레트의 강조색(accent) 배지나 형광펜 배경을 적용해 시각적 계층을 뚜렷하게 만들어 줘.",
  },
  {
    id: 10,
    symptom: "PDF 표나 쪽수·학년 정보가 틀리게 적혀 나왔다",
    reason: "PDF 텍스트 추출 과정에서 표의 열 순서가 섞였거나 AI가 추측했기 때문입니다.",
    fixPrompt:
      "내가 붙여넣은 원본 텍스트에 없는 숫자, 학년, 쪽수, 기관명은 절대 임의로 지어내지 마. 불명확한 부분은 [원문 확인 필요]로 표시하고 수정된 대본과 장면 텍스트를 다시 출력해 줘.",
  },
  {
    id: 11,
    symptom: "일시정지·다시보기·구간 이동이 안 된다",
    reason: "setTimeout 체인으로만 애니메이션을 만들어 제어가 불가능하기 때문입니다.",
    fixPrompt:
      "setTimeout 대신 requestAnimationFrame + 단일 currentTime(초) 기반 타임라인으로 구조를 바꿔서 재생/일시정지/처음부터/장면 점프(진행 바 클릭)가 오디오와 함께 정확히 연동되게 만들어 줘.",
  },
  {
    id: 12,
    symptom: "Vercel에 올렸는데 이미지나 오디오가 404로 안 뜬다",
    reason: "절대 경로(/C:/...)나 잘못된 상대 경로를 사용했기 때문입니다.",
    fixPrompt:
      "모든 이미지·음성·음악 경로를 index.html 기준의 상대 경로(./assets/...)로 통일하고 파일명에 공백이나 특수문자가 없도록 정리해 줘.",
  },
];
