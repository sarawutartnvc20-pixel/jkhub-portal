import { NextResponse } from "next/server";
import { getAuthenticatedMember, getMemberHistory } from "@/lib/jkhub/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const member = await getAuthenticatedMember(req);
  if (!member) {
    return NextResponse.json(
      { ok: false, message: "กรุณาเข้าสู่ระบบสมาชิกก่อนดูประวัติการจอง" },
      { status: 401 }
    );
  }
  const history = await getMemberHistory(member.id);
  return NextResponse.json(
    {
      ok: true,
      summary: {
        displayName: member.displayName,
        email: member.email,
        totalBookings: Math.max(Number(member.totalBookings || 0), history.length),
        totalSpent: Number(member.totalSpent || 0),
        loyaltyHours: Math.max(0, Number(member.loyaltyHours || 0)),
        freeHours: Math.max(0, Number(member.freeHours || 0)),
      },
      history,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
