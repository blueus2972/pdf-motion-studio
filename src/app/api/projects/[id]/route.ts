import { NextResponse } from "next/server";
import { deleteProject, readProject, writeProject } from "@/lib/storage";
import type { StudioProject } from "@/types/studio";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await readProject(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load project" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await readProject(id);
    const patch = (await req.json()) as Partial<StudioProject>;

    if (!existing) {
      // Allow re-hydrating a full project payload if serverless /tmp was recycled
      if (patch && patch.id === id && patch.style && patch.webapp) {
        const saved = await writeProject(patch as StudioProject);
        return NextResponse.json({ project: saved });
      }
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const merged: StudioProject = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
    };

    const saved = await writeProject(merged);
    return NextResponse.json({ project: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update project" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteProject(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete project" },
      { status: 500 }
    );
  }
}
