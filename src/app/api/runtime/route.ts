import { NextResponse } from "next/server";
import { IS_VERCEL_RUNTIME } from "@/lib/storage";

export async function GET() {
  return NextResponse.json({
    mode: IS_VERCEL_RUNTIME ? "vercel" : "local",
    mp4Supported: !IS_VERCEL_RUNTIME,
  });
}
