import { NextResponse } from "next/server";
import { isAuthorizedCron, isAuthorizedAdmin } from "@/lib/adminAuth";
import { getPool } from "@/lib/db";
import { processDueJobs, redactExpiredPii } from "@/lib/jobs";
import { log, truncateError } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Invoked by Vercel Cron every minute (see vercel.json). Durable queue
 * processing happens here — never as an unawaited promise in a request. */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req) && !isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const summary = await processDueJobs();
    const redacted = await redactExpiredPii(getPool());
    if (redacted > 0) log.info("pii retention redaction", { redacted });
    return NextResponse.json({ ...summary, redacted });
  } catch (err) {
    log.error("job processor run failed", { error: truncateError(err) });
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }
}

export const POST = GET;
