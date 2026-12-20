import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { sanitizeVercelProjectName } from "@/lib/vercel-deployer";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action: "upload-file" | "create-deployment";
      vercelToken?: string;
      teamId?: string;
      filePath?: string;
      base64?: string;
      vercelProjectName?: string;
      files?: Array<{ file: string; sha: string; size: number }>;
    };

    if (!body.vercelToken?.trim()) {
      return NextResponse.json(
        { error: "Vercel Access Token이 필요합니다." },
        { status: 400 }
      );
    }

    const token = body.vercelToken.trim();
    const query = body.teamId?.trim()
      ? `?teamId=${encodeURIComponent(body.teamId.trim())}`
      : "";

    if (body.action === "upload-file") {
      const buffer = Buffer.from(body.base64 || "", "base64");
      const sha = crypto.createHash("sha1").update(buffer).digest("hex");

      const uploadRes = await fetch(`https://api.vercel.com/v2/files${query}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream",
          "x-vercel-digest": sha,
          "Content-Length": String(buffer.byteLength),
        },
        body: new Uint8Array(buffer),
      });

      if (!uploadRes.ok && uploadRes.status !== 409) {
        const errText = await uploadRes.text().catch(() => "");
        return NextResponse.json(
          {
            error: `Vercel 파일 업로드 실패 (${body.filePath}, HTTP ${uploadRes.status}): ${errText.slice(0, 180)}`,
          },
          { status: 500 }
        );
      }

      return NextResponse.json({
        sha,
        size: buffer.byteLength,
      });
    }

    if (body.action === "create-deployment") {
      const projectName = sanitizeVercelProjectName(
        body.vercelProjectName || "pdf-motion-cinema"
      );

      const deployRes = await fetch(
        `https://api.vercel.com/v13/deployments${query}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: projectName,
            target: "production",
            projectSettings: { framework: null },
            files: body.files || [],
          }),
        }
      );

      const data = (await deployRes.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };

      if (!deployRes.ok || !data.url) {
        return NextResponse.json(
          {
            error:
              data.error?.message ||
              `Vercel 배포 생성 실패 (HTTP ${deployRes.status})`,
          },
          { status: 500 }
        );
      }

      const liveUrl = data.url.startsWith("http")
        ? data.url
        : `https://${data.url}`;

      return NextResponse.json({
        deploymentId: data.id || `dep_${Date.now()}`,
        url: liveUrl,
        projectName,
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Vercel 배포 요청 오류" },
      { status: 500 }
    );
  }
}
