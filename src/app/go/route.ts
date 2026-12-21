import { NextRequest, NextResponse } from "next/server";
import { getQueueFullStatus, resolveStreamUrl } from "@/lib/queue-full-store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { queueFull } = await getQueueFullStatus();

  const destination = queueFull
    ? new URL("/queue-full", req.url)
    : new URL("/home.html", resolveStreamUrl()).toString();

  const res = NextResponse.redirect(destination, 307);
  res.headers.set(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate"
  );
  res.headers.set("Pragma", "no-cache");
  return res;
}
