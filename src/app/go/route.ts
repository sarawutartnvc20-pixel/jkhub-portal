import { NextRequest, NextResponse } from "next/server";
import { getQueueFullStatus } from "@/lib/queue-full-store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { queueFull } = await getQueueFullStatus();

  // Route customers to our 24/7 Cloud Home page (works even when the gaming PC is off!)
  const destination = queueFull
    ? new URL("/queue-full", req.url)
    : new URL("/home", req.url);

  const response = NextResponse.redirect(destination, { status: 302 });
  response.headers.set(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate"
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}
