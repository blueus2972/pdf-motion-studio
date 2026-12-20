import fs from "node:fs";
import fsp from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getMimeTypeFromExt, resolveSafeProjectPath } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string; path: string[] }> }
) {
  try {
    const { id, path: segments } = await context.params;
    const relativePath = segments.join("/");
    const fullPath = resolveSafeProjectPath(id, relativePath);
    const stat = await fsp.stat(fullPath);
    const mimeType = getMimeTypeFromExt(fullPath);

    const range = req.headers.get("range");
    if (range) {
      const match = range.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = Number.parseInt(match[1], 10);
        const end = match[2]
          ? Math.min(stat.size - 1, Number.parseInt(match[2], 10))
          : stat.size - 1;
        const chunkSize = end - start + 1;
        const nodeStream = fs.createReadStream(fullPath, { start, end });
        const webStream = Readable.toWeb(nodeStream) as ReadableStream;

        return new NextResponse(webStream, {
          status: 206,
          headers: {
            "Content-Type": mimeType,
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
            "Accept-Ranges": "bytes",
            "Content-Length": String(chunkSize),
            "Cache-Control": "no-store",
          },
        });
      }
    }

    const buffer = await fsp.readFile(fullPath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(stat.size),
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
