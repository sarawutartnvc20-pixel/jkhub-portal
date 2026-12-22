import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const JOYKEYHUB_DRIVE_URL =
  "https://drive.google.com/uc?export=download&id=1PTZ_e1TuWDNx9uUE5L7M8OwLHeGI-M9K";

export async function GET() {
  return NextResponse.redirect(JOYKEYHUB_DRIVE_URL, {
    status: 302,
    headers: { "Cache-Control": "no-store" },
  });
}
