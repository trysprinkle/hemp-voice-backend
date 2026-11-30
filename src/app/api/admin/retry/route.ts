import { NextResponse } from "next/server";
import { z } from "zod";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { getPool } from "@/lib/db";
import { retryJob } from "@/lib/jobs";

export const dynamic = "force-dynamic";

const schema = z.object({ job_id: z.string().uuid() });

/** Manual retry of a failed/dead forwarding job. */
export async function POST(req: Request) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "job_id (uuid) required" }, { status: 400 });
  }
  const result = await retryJob(getPool(), parsed.data.job_id);
  if (result === "not_found") {
    return NextResponse.json({ error: "job_not_found" }, { status: 404 });
  }
  return NextResponse.json({ status: result });
}
