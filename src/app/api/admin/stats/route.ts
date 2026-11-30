import { NextResponse } from "next/server";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { getPool } from "@/lib/db";
import { getDashboardStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

/** Protected aggregate processing statistics (no customer data). */
export async function GET(req: Request) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const stats = await getDashboardStats(getPool());
  return NextResponse.json(stats);
}
