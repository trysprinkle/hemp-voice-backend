import { NextResponse } from "next/server";
import { z } from "zod";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { getPool } from "@/lib/db";
import { log } from "@/lib/logger";

export const dynamic = "force-dynamic";

const schema = z
  .object({
    store_id: z.string().uuid().optional(),
    order_id: z.string().trim().min(1).optional(),
    email: z.string().trim().email().optional(),
  })
  .refine((v) => v.email || (v.store_id && v.order_id), {
    message: "provide email, or store_id + order_id",
  });

/** Customer deletion request: redacts stored PII for matching authorization
 * records. Consent metadata (order id, version, timestamp) is retained as
 * the minimal evidence of the authorization event. */
export async function POST(req: Request) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_input", issues: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }

  const { store_id, order_id, email } = parsed.data;
  const where = email
    ? "lower(email) = lower($1)"
    : "store_id = $1 AND order_id = $2";
  const params = email ? [email] : [store_id, order_id];

  const { rowCount } = await getPool().query(
    `UPDATE customer_authorizations
     SET first_name = NULL, last_name = NULL, email = NULL,
         address1 = NULL, address2 = NULL, city = NULL, state = NULL,
         zip = NULL, country = NULL, pii_redacted_at = now()
     WHERE pii_redacted_at IS NULL AND ${where}`,
    params
  );

  log.info("deletion request processed", { redacted: rowCount ?? 0 });
  return NextResponse.json({ redacted: rowCount ?? 0 });
}
