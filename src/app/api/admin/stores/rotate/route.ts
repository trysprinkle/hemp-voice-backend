import { NextResponse } from "next/server";
import { z } from "zod";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { getPool } from "@/lib/db";
import { rotateStoreToken } from "@/lib/stores";

export const dynamic = "force-dynamic";

const schema = z.object({ store_id: z.string().uuid() });

/** Rotates a store's integration credential. The previous credential stops
 * working immediately. */
export async function POST(req: Request) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "store_id (uuid) required" }, { status: 400 });
  }
  const result = await rotateStoreToken(getPool(), parsed.data.store_id);
  if (!result) {
    return NextResponse.json({ error: "store_not_found" }, { status: 404 });
  }
  return NextResponse.json({
    store: result.store,
    integration_credential: result.token,
    note: "Save this credential now — it cannot be retrieved again.",
  });
}
