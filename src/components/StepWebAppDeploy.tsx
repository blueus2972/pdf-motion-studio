"use client";

import { useState } from "react";
import {
  Globe,
  Rocket,
  Download,
  ExternalLink,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
} from "lucide-react";
import type { DeploymentRecord, StudioProject, WebAppConfig } from "@/types/studio";
import { ENDING_ACTION_OPTIONS, USAGE_CONTEXT_OPTIONS } from "@/lib/constants";
import {
  buildCinemaWebAppInBrowser,
  deployBrowserBundleToVercel,
  downloadBrowserWebAppZip,
} from "@/lib/webapp-client-builder";
import { idbSaveProject } from "@/lib/browser-store";

interface StepWebAppDeployProps {
  runtimeMode: "local" | "vercel";
  assetUrlMap: Record<string, string>;
  project: StudioProject;
  onUpdateWebApp: (next: WebAppConfig) => void;
  onProjectChange: (next: StudioProject) => void;
}

export function StepWebAppDeploy({
  runtimeMode,
  assetUrlMap,
  project,
  onUpdateWebApp,
  onProjectChange,
}: StepWebAppDeployProps) {
  const isWebMode = runtimeMode === "vercel";
  const w = project.webapp;
  const [building, setBuilding] = useState(false);
  const [buildInfo, setBuildInfo] = useState<{
    previewUrl?: string;
    previewHtmlDoc?: string;
    fileCount: number;
    totalBytes: number;
    episodeCount: number;
  } | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);

  const [vercelToken, setVercelToken] = useState("");
  const [vercelProjectName, setVercelProjectName] = useState(
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "pdf-motion-cinema"
  );
  const [teamId, setTeamId] = useState("");
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successUrl, setSuccessUrl] = useState<string | null>(null);

  const selectedChapters = project.chapters.filter((c) => c.selected);

  function patch(partial: Partial<WebAppConfig>) {
    onUpdateWebApp({ ...w, ...partial });
  }

  async function handleBuildWebApp() {
    setError(null);
    setBuilding(true);
    try {
      if (isWebMode) {
        const bundle = await buildCinemaWebAppInBrowser(project, assetUrlMap);
        setBuildInfo({
          previewHtmlDoc: bundle.indexHtmlPreview,
          fileCount: bundle.fileCount,
          totalBytes: bundle.totalBytes,
          episodeCount: bundle.episodeCount,
        });
        setPreviewNonce((n) => n + 1);
        return;
      }

      const res = await fetch(`/api/projects/${project.id}/webapp/build`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "상영관 웹앱 빌드 실패");
      setBuildInfo(data);
      setPreviewNonce((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "웹앱 빌드 오류");
    } finally {
      setBuilding(false);
    }
  }

  async function handleDownloadZip() {
    setError(null);
    if (isWebMode) {
      try {
        await downloadBrowserWebAppZip(project, assetUrlMap);
      } catch (err) {
        setError(err instanceof Error ? err.message : "ZIP 다운로드 실패");
      }
      return;
    }
    window.location.href = `/api/projects/${project.id}/webapp/zip`;
  }

  async function handleDeployVercel() {
    if (!vercelToken.trim()) {
      setError("Vercel Access Token을 입력해 주세요.");
      return;
    }
    setError(null);
    setSuccessUrl(null);
    setDeploying(true);
    try {
      if (isWebMode) {
        const deployed = await deployBrowserBundleToVercel({
          project,
          assetUrlMap,
          vercelToken: vercelToken.trim(),
          vercelProjectName: vercelProjectName.trim() || project.name,
          teamId: teamId.trim() || undefined,
        });
        const record: DeploymentRecord = {
          id: deployed.deploymentId,
          provider: "vercel-api",
          projectName: deployed.projectName,
          url: deployed.url,
          createdAt: new Date().toISOString(),
          status: "ready",
        };
        const updated = await idbSaveProject({
          ...project,
          deployments: [record, ...project.deployments].slice(0, 20),
        });
        onProjectChange(updated);
        setSuccessUrl(record.url || null);
        return;
      }

      const res = await fetch(`/api/projects/${project.id}/deploy/vercel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vercelToken: vercelToken.trim(),
          vercelProjectName: vercelProjectName.trim() || project.name,
          teamId: teamId.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Vercel 배포 실패");
      onProjectChange(data.project);
      setSuccessUrl(data.deployment.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Vercel 배포 오류");
    } finally {
      setDeploying(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Cinema WebApp Configuration */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              6. 상영관 웹앱 조립 &amp; Vercel 배포
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              선택한 챕터({selectedChapters.length}개)의 HTML 모션 영상과 MP4
              파일, 핵심 요약, 마무리 활동을 하나의 반응형 상영관 웹앱(`06_webapp`)으로
              묶어 Vercel에 바로 배포합니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={building}
              onClick={handleBuildWebApp}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {building ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              상영관 웹앱 생성 / 갱신
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadZip()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Vercel Drop용 ZIP 다운로드
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              상영관 웹앱 제목
            </label>
            <input
              type="text"
              value={w.cinemaTitle}
              onChange={(e) => patch({ cinemaTitle: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              부제목 / 소개 문구
            </label>
            <input
              type="text"
              value={w.subtitle}
              onChange={(e) => patch({ subtitle: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              활용 상황
            </label>
            <select
              value={w.usageContext}
              onChange={(e) => patch({ usageContext: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
            >
              {USAGE_CONTEXT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              영상 끝 마무리 활동
            </label>
            <select
              value={w.endingAction}
              onChange={(e) => patch({ endingAction: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
            >
              {ENDING_ACTION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Display toggles */}
        <div className="flex flex-wrap gap-4 rounded-xl bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700">
          {[
            { key: "showHtmlPlayer" as const, label: "HTML 모션 플레이어 포함" },
            {
              key: "showMp4Player" as const,
              label: "MP4 영상 재생·다운로드 포함",
            },
            { key: "showSummary" as const, label: "챕터 핵심 요약 카드 표시" },
            { key: "showTranscript" as const, label: "전체 대본 표시" },
          ].map((opt) => (
            <label key={opt.key} className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={w[opt.key]}
                onChange={(e) => patch({ [opt.key]: e.target.checked })}
                className="h-4 w-4 rounded accent-indigo-600"
              />
              {opt.label}
            </label>
          ))}
        </div>

        {/* Ending activity choices */}
        {!w.endingAction.includes("별도 활동 없이") && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  마무리 활동 제목
                </label>
                <input
                  type="text"
                  value={w.endingHeading}
                  onChange={(e) => patch({ endingHeading: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  안내 질문 / 설명
                </label>
                <input
                  type="text"
                  value={w.endingPrompt}
                  onChange={(e) => patch({ endingPrompt: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  선택 버튼 항목
                </span>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      practiceChoices: [...w.practiceChoices, "새 실천 항목"],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> 항목 추가
                </button>
              </div>
              {w.practiceChoices.map((choice, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={choice}
                    onChange={(e) => {
                      const next = [...w.practiceChoices];
                      next[idx] = e.target.value;
                      patch({ practiceChoices: next });
                    }}
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patch({
                        practiceChoices: w.practiceChoices.filter(
                          (_, i) => i !== idx
                        ),
                      })
                    }
                    className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              출처 표기
            </label>
            <input
              type="text"
              value={w.attribution}
              onChange={(e) => patch({ attribution: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              생성형 AI 활용 고지
            </label>
            <input
              type="text"
              value={w.aiDisclosure}
              onChange={(e) => patch({ aiDisclosure: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {successUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Vercel 배포가 완료되었습니다!
          </div>
          <a
            href={successUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            {successUrl} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {/* 2. Live WebApp Preview + Vercel Deployment */}
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                상영관 웹앱 실시간 미리보기
              </h3>
              {buildInfo && (
                <p className="text-[11px] text-slate-500">
                  {buildInfo.episodeCount}개 챕터 · 총 {buildInfo.fileCount}개
                  파일 · {(buildInfo.totalBytes / 1024 / 1024).toFixed(2)} MB
                </p>
              )}
            </div>
            {buildInfo?.previewUrl && (
              <a
                href={buildInfo.previewUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                전체 화면 열기 <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          <div className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 min-h-[460px]">
            {buildInfo?.previewHtmlDoc ? (
              <iframe
                key={`webdoc-${previewNonce}`}
                srcDoc={buildInfo.previewHtmlDoc}
                title="Cinema WebApp Preview"
                className="h-[520px] w-full border-0 bg-white"
              />
            ) : buildInfo?.previewUrl ? (
              <iframe
                key={previewNonce}
                src={`${buildInfo.previewUrl}?v=${previewNonce}`}
                title="Cinema WebApp Preview"
                className="h-[520px] w-full border-0 bg-white"
              />
            ) : (
              <div className="flex h-[460px] flex-col items-center justify-center p-6 text-center text-xs text-slate-500 gap-2">
                <Globe className="h-8 w-8 text-slate-400" />
                <p>
                  위에서 &lsquo;상영관 웹앱 생성 / 갱신&rsquo; 버튼을 누르면
                  배포 전 완성된 웹앱을 이곳에서 직접 눌러볼 수 있습니다.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          {/* Vercel Direct Deploy Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white">
                <Rocket className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Vercel 원클릭 자동 배포
                </h3>
                <p className="text-[11px] text-slate-500">
                  토큰은 프로젝트 파일에 저장되지 않고 배포 요청에만 사용됩니다.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Vercel 프로젝트 주소명 (영문 소문자·하이픈)
                </label>
                <input
                  type="text"
                  value={vercelProjectName}
                  onChange={(e) => setVercelProjectName(e.target.value)}
                  placeholder="my-pdf-cinema"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">
                    Vercel Access Token
                  </label>
                  <a
                    href="https://vercel.com/account/tokens"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    토큰 발급받기 <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <input
                  type="password"
                  value={vercelToken}
                  onChange={(e) => setVercelToken(e.target.value)}
                  placeholder="vercel_..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Team ID (팀 계정일 때만 입력, 개인 계정은 비워두세요)
                </label>
                <input
                  type="text"
                  value={teamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  placeholder="선택 사항"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>

              <button
                type="button"
                disabled={deploying}
                onClick={handleDeployVercel}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {deploying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Vercel에 파일 업로드 및 배포 중...
                  </>
                ) : (
                  <>
                    <Rocket className="h-4 w-4" /> 지금 Vercel로 배포하기
                  </>
                )}
              </button>
            </div>

            <div className="border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">
              토큰 없이 바로 올리고 싶다면{" "}
              <button
                type="button"
                onClick={() => void handleDownloadZip()}
                className="font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                ZIP 파일 다운로드
              </button>
              → 압축 해제 후{" "}
              <a
                href="https://vercel.com/new"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-slate-800 hover:underline"
              >
                Vercel / GitHub
              </a>
              에 폴더째 끌어다 놓으셔도 됩니다.
            </div>
          </div>

          {/* Deployment History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-xs font-bold text-slate-900">
              배포 기록 ({project.deployments.length})
            </h3>
            {project.deployments.length === 0 ? (
              <p className="text-xs text-slate-400">
                아직 배포 기록이 없습니다.
              </p>
            ) : (
              <div className="space-y-2">
                {project.deployments.map((dep) => (
                  <div
                    key={dep.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">
                        {dep.projectName}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(dep.createdAt).toLocaleString("ko-KR")}
                      </span>
                    </div>
                    {dep.url && (
                      <a
                        href={dep.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 break-all font-medium text-indigo-600 hover:underline"
                      >
                        {dep.url} <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
