"use client";

import { useEffect, useState, useCallback } from "react";
import {
  FileText,
  Plus,
  Trash2,
  FolderOpen,
  Film,
  Rocket,
  Sparkles,
  ExternalLink,
  Loader2,
  Globe,
} from "lucide-react";
import type { ProjectSummary, StudioProject } from "@/types/studio";
import { StudioShell } from "@/components/StudioShell";
import {
  idbCreateProject,
  idbDeleteProject,
  idbGetProject,
  idbListProjects,
} from "@/lib/browser-store";

interface HomeClientProps {
  runtimeMode: "local" | "vercel";
}

export function HomeClient({ runtimeMode }: HomeClientProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeProject, setActiveProject] = useState<StudioProject | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const isWebMode = runtimeMode === "vercel";

  const loadProjects = useCallback(async () => {
    setLoadingList(true);
    try {
      if (isWebMode) {
        const list = await idbListProjects();
        setProjects(list);
      } else {
        const res = await fetch("/api/projects");
        const data = await res.json();
        setProjects(data.projects || []);
      }
    } finally {
      setLoadingList(false);
    }
  }, [isWebMode]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  async function handleCreateProject() {
    setCreating(true);
    try {
      if (isWebMode) {
        const created = await idbCreateProject(newName.trim() || undefined);
        setNewName("");
        setActiveProject(created);
      } else {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: newName.trim() || undefined }),
        });
        const data = await res.json();
        if (res.ok && data.project) {
          setNewName("");
          setActiveProject(data.project);
        }
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleOpenProject(id: string) {
    if (isWebMode) {
      const proj = await idbGetProject(id);
      if (proj) setActiveProject(proj);
    } else {
      const res = await fetch(`/api/projects/${id}`);
      const data = await res.json();
      if (res.ok && data.project) {
        setActiveProject(data.project);
      }
    }
  }

  async function handleDeleteProject(id: string) {
    if (!confirm("이 프로젝트와 저장된 모든 파일을 삭제할까요?")) return;
    if (isWebMode) {
      await idbDeleteProject(id);
    } else {
      await fetch(`/api/projects/${id}`, { method: "DELETE" });
    }
    await loadProjects();
  }

  if (activeProject) {
    return (
      <StudioShell
        runtimeMode={runtimeMode}
        project={activeProject}
        onProjectChange={setActiveProject}
        onBackHome={() => {
          setActiveProject(null);
          void loadProjects();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen">
      {/* Hero */}
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
            {isWebMode ? (
              <>
                <Globe className="h-3.5 w-3.5" />
                PDF Motion Studio · 웹 모드 (브라우저 IndexedDB 자동 저장 · API 비용 0원)
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                PDF Motion Studio · 개인용 로컬 스튜디오 (HTML + MP4 + API 비용 0원)
              </>
            )}
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            PDF를 올리면 챕터 정리부터
            <br />
            HTML 모션 영상 · MP4 · 상영관 웹앱 · Vercel 배포까지
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600">
            별도 AI API 과금 없이 Claude·Gemini 프롬프트로 대본·이미지·음성·음악을
            만들고, 이 스튜디오에서 파일 정리·오디오 길이 측정·HTML/MP4 영상 생성·상영관
            웹앱 조립·Vercel 배포를 한 흐름으로 끝냅니다.
          </p>

          {/* Create New Project Bar */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreateProject();
              }}
              placeholder="새 프로젝트 이름 (비워두면 PDF 파일명으로 자동 설정)"
              className="w-full max-w-md rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={creating}
              onClick={handleCreateProject}
              className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-bold text-white shadow-xs hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              새 PDF 프로젝트 시작
            </button>
          </div>

          {/* 3 Highlight Badges */}
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {[
              {
                icon: FileText,
                title: "모든 PDF 자동 챕터 분해",
                desc: "브라우저에서 직접 PDF를 분석해 용량 제한 없이 챕터를 정리하고 원하는 부분만 선택",
              },
              {
                icon: Film,
                title: "HTML 모션 + 실제 MP4 출력",
                desc: "음성 길이 자동 측정으로 싱크를 맞추고, 웹에서는 HTML 모션 / PC 로컬에서는 MP4까지 렌더링",
              },
              {
                icon: Rocket,
                title: "상영관 웹앱 & Vercel 원클릭 배포",
                desc: "영상·요약·대본·마무리 활동이 담긴 상영관 웹앱을 자동 조립해 ZIP 또는 Vercel로 즉시 배포",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <Icon className="h-5 w-5 text-indigo-600" />
                  <h3 className="mt-2 text-sm font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Saved Projects List */}
      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-slate-700" />
            <h2 className="text-base font-bold text-slate-900">
              내 프로젝트 ({projects.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            {isWebMode
              ? "저장 위치: 현재 브라우저 IndexedDB (내 기기 전용)"
              : "저장 경로: workspace/projects/"}
          </span>
        </div>

        {loadingList ? (
          <div className="mt-6 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> 프로젝트 목록 불러오는
            중...
          </div>
        ) : projects.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white/80 p-12 text-center text-sm text-slate-500">
            아직 만든 프로젝트가 없습니다. 위에서 &lsquo;새 PDF 프로젝트
            시작&rsquo;을 눌러 첫 자료를 올려 보세요!
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <div
                key={p.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 line-clamp-1">
                      {p.name}
                    </h3>
                    <button
                      type="button"
                      onClick={() => void handleDeleteProject(p.id)}
                      className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      title="프로젝트 삭제"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 truncate">
                    {p.sourcePdfName
                      ? `${p.sourcePdfName} (${p.pageCount}쪽)`
                      : "PDF 미등록"}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
                      챕터 {p.chapterCount}개 (선택 {p.selectedChapterCount})
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-indigo-700">
                      에셋 {p.assetCount}개
                    </span>
                  </div>

                  {p.lastDeployUrl && (
                    <a
                      href={p.lastDeployUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline truncate max-w-full"
                    >
                      배포됨: {p.lastDeployUrl}{" "}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-400">
                    {new Date(p.updatedAt).toLocaleDateString("ko-KR")}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleOpenProject(p.id)}
                    className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-600 transition cursor-pointer"
                  >
                    열기 →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
