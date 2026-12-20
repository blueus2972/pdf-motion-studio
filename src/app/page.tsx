import { HomeClient } from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const runtimeMode = process.env.VERCEL === "1" ? "vercel" : "local";
  return <HomeClient runtimeMode={runtimeMode} />;
}
