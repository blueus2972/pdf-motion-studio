import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PDF Motion Studio · PDF를 모션 영상과 상영관 웹앱으로",
  description:
    "PDF 자료를 챕터별로 정리하고, Claude·Gemini 프롬프트로 대본·이미지·음성·음악을 모아 HTML 모션 그래픽과 MP4 영상, 상영관 웹앱을 만들어 Vercel로 배포하는 개인용 스튜디오",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#f7f6f2] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
