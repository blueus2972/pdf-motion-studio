"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, ChevronDown, ChevronUp } from "lucide-react";

interface ExternalToolLink {
  label: string;
  href: string;
}

interface CopyPromptCardProps {
  title: string;
  subtitle?: string;
  badge?: string;
  prompt: string;
  defaultCollapsed?: boolean;
  tools?: ExternalToolLink[];
}

export function CopyPromptCard({
  title,
  subtitle,
  badge,
  prompt,
  defaultCollapsed = false,
  tools = [
    { label: "Claude", href: "https://claude.ai/" },
    { label: "Gemini", href: "https://gemini.google.com/" },
  ],
}: CopyPromptCardProps) {
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const el = document.createElement("textarea");
      el.value = prompt;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {badge && (
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                {badge}
              </span>
            )}
            <h4 className="text-sm font-bold text-slate-900">{title}</h4>
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tools.map((t) => (
            <a
              key={t.label}
              href={t.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
            >
              {t.label}
              <ExternalLink className="h-3 w-3" />
            </a>
          ))}
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              copied
                ? "bg-emerald-600 text-white"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" /> 복사 완료
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> 프롬프트 복사
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 cursor-pointer"
            title={collapsed ? "펼치기" : "접기"}
          >
            {collapsed ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="relative">
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words bg-slate-950/[0.02] p-4 font-mono text-xs leading-relaxed text-slate-700">
            {prompt}
          </pre>
          <div className="border-t border-slate-100 px-4 py-1.5 text-right text-[11px] text-slate-400">
            총 {prompt.length.toLocaleString()}자
          </div>
        </div>
      )}
    </div>
  );
}
