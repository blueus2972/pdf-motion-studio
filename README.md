# PDF Motion Studio

PDF 자료를 업로드해 챕터별로 정리하고, Claude · Gemini 프롬프트로 대본·이미지·음성·배경음악을 만든 뒤 **HTML 모션 그래픽**, **실제 MP4 영상 파일**, **상영관 웹앱**, **Vercel 배포**까지 한 번에 처리하는 개인용 제작 스튜디오입니다.

## 빠른 실행 (Windows)

1. `start-studio.bat` 파일을 더블 클릭하거나, 터미널에서 아래 명령을 실행합니다:
   ```powershell
   cd c:\Users\서정만\pdf-motion-studio
   npm.cmd run dev
   ```
2. 브라우저에서 [http://localhost:3030](http://localhost:3030) 에 접속합니다.

## 프로젝트 파일 저장 구조

모든 프로젝트와 업로드된 재료, 결과물은 `workspace/projects/<프로젝트ID>/` 폴더에 자동 정리됩니다.
- `01_source/` — 업로드한 원본 PDF
- `02_images/` — 장면별 이미지
- `03_voice/` — 내레이션 음성 (업로드 시 길이 자동 측정)
- `04_bgm/` — 배경음악
- `05_video/` — 생성된 HTML 모션 그래픽 및 렌더링된 `.mp4` 영상
- `06_webapp/` — 배포용 상영관 웹앱 패키지 (`index.html`, `videos/`, `assets/`)
- `project.json` — 프로젝트 설정 및 스토리보드 데이터

## 향후 공개 웹서비스로 전환 시 참고
- 앱 내부에 AI API 호출을 두지 않아 유지비 부담 없이 정적/서버리스 배포에 적합합니다.
- 로컬 전용 기능(파일 시스템 저장, FFmpeg MP4 렌더링)은 `src/lib/storage.ts`, `src/lib/mp4-renderer.ts`에 분리되어 있어 추후 클라우드 스토리지 및 원격 렌더 워커로 교체할 수 있습니다.
