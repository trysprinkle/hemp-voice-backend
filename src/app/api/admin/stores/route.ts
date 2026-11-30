import { NextResponse } from "next/server";
import { z } from "zod";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { getPool } from "@/lib/db";
import { createStore, listStores, setStoreActive } from "@/lib/stores";

export const dynamic = "force-dynamic";

/** Lists partner stores (configuration only — no credentials, no customers). */
export async function GET(req: Request) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ stores: await listStores(getPool()) });
}

const createSchema = z.object({
  shopify_domain: z
    .string()
    .trim()
    .min(4)
    .max(255)
    .regex(/^[a-z0-9.-]+$/i, "must be a bare domain, e.g. shop.myshopify.com"),
  brand_name: z.string().trim().min(1).max(100),
  consent_disclosure_version: z.string().trim().max(32).optional(),
});

/** Registers a new partner store. The integration credential is returned in
 * this response exactly once and is stored only as a hash. */
export async function POST(req: Request) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_input", issues: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }
  try {
    const { store, token } = await createStore(getPool(), parsed.data);
    return NextResponse.json(
      {
        store,
        integration_credential: token,
        note: "Save this credential now — it cannot be retrieved again.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes("duplicate key")) {
      return NextResponse.json({ error: "domain_already_registered" }, { status: 409 });
    }
    throw err;
  }
}

const patchSchema = z.object({
  store_id: z.string().uuid(),
  active: z.boolean(),
});

/** Activates/deactivates a partner store. */
export async function PATCH(req: Request) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  const updated = await setStoreActive(
    getPool(),
    parsed.data.store_id,
    parsed.data.active
  );
  if (!updated) {
    return NextResponse.json({ error: "store_not_found" }, { status: 404 });
  }
  return NextResponse.json({ status: "updated" });
}
