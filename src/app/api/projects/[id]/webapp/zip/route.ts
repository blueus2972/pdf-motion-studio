import { NextResponse } from "next/server";
import { readProject } from "@/lib/storage";
import { buildCinemaWebApp, buildWebAppZipBuffer } from "@/lib/webapp-builder";

export const runtime = "nodejs";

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

    await buildCinemaWebApp(project);
    const zipBuffer = await buildWebAppZipBuffer(id);
    const safeName = encodeURIComponent(`${project.name || "webapp"}-vercel.zip`);

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="cinema-webapp.zip"; filename*=UTF-8''${safeName}`,
        "Content-Length": String(zipBuffer.byteLength),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ZIP 생성 실패" },
      { status: 500 }
    );
  }
}
