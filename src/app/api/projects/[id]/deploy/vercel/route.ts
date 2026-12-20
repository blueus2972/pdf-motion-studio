import { NextResponse } from "next/server";
import { readProject, writeProject } from "@/lib/storage";
import { buildCinemaWebApp } from "@/lib/webapp-builder";
import { deployWebAppToVercel } from "@/lib/vercel-deployer";
import type { DeploymentRecord } from "@/types/studio";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await readProject(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const body = (await req.json()) as {
      vercelToken?: string;
      vercelProjectName?: string;
      teamId?: string;
    };

    if (!body.vercelToken?.trim()) {
      return NextResponse.json(
        { error: "Vercel Access Token을 입력해 주세요." },
        { status: 400 }
      );
    }

    // Ensure fresh build before deployment
    await buildCinemaWebApp(project);

    const deployed = await deployWebAppToVercel({
      projectId: id,
      vercelToken: body.vercelToken,
      vercelProjectName: body.vercelProjectName || project.name,
      teamId: body.teamId?.trim() || undefined,
    });

    const record: DeploymentRecord = {
      id: deployed.deploymentId,
      provider: "vercel-api",
      projectName: deployed.projectName,
      url: deployed.url,
      createdAt: new Date().toISOString(),
      status: "ready",
    };

    const updated = await writeProject({
      ...project,
      deployments: [record, ...project.deployments].slice(0, 20),
    });

    return NextResponse.json({
      deployment: record,
      project: updated,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Vercel 배포 실패" },
      { status: 500 }
    );
  }
}
