# Shopify Flow — Hemp Voice connection

Shopify Flow sends opted-in, paid orders from the merchant's store to the
central Hemp Voice backend. No public Shopify app, OAuth flow, or app-store
review is required.

> **Plan requirement:** the **Send HTTP request** action is available on
> Shopify, Advanced, and Plus plans (Flow itself is bundled with these plans).
> If the store's plan does not offer the Send HTTP request action, see
> [Alternative integration](#alternative-integration-without-flow-http) below —
> do **not** attempt to send data from theme JavaScript.

## Prerequisites

1. The store is registered as a Hemp Voice partner and you have its
   **integration credential** (`hv_live_…`), issued via
   `POST /api/admin/stores` and shown exactly once.
2. The consent checkbox is installed (Checkout Blocks on Plus, or the Liquid
   snippet on standard stores) and writes the `hemp_voice_consent` attribute.
3. You know the backend URL, e.g. `https://YOUR-VERCEL-DOMAIN.vercel.app`.

## Workflow configuration

Create a new workflow in **Shopify admin → Apps → Flow**:

### Trigger

**Order paid**

### Condition

Check that the order carries an affirmative Hemp Voice authorization:

- Click **Add condition** → **Order** → `customAttributes`.
- Configure: *If any of `order.customAttributes`* …
  - `key` **equals** `hemp_voice_consent`, **and**
  - `value` **equals** `yes`.

Orders without the attribute, or with any other value, never leave the store.

### Action — Send HTTP request

| Field | Value |
| --- | --- |
| HTTP method | `POST` |
| URL | `https://YOUR-VERCEL-DOMAIN.vercel.app/api/v1/shopify/orders` |
| Header 1 | `Authorization`: `Bearer hv_live_…` (the store's credential) |
| Header 2 | `Content-Type`: `application/json` |

**Body** (Flow renders the Liquid variables before sending):

```liquid
{
  "shop_domain": "{{ shop.myshopifyDomain }}",
  "order_id": "{{ order.legacyResourceId }}",
  "order_created_at": "{{ order.createdAt }}",
  "consent": "{% for attribute in order.customAttributes %}{% if attribute.key == 'hemp_voice_consent' %}{{ attribute.value }}{% endif %}{% endfor %}",
  "consent_version": "{% for attribute in order.customAttributes %}{% if attribute.key == 'hemp_voice_consent_version' %}{{ attribute.value }}{% endif %}{% endfor %}",
  "residential_address_confirmed": true,
  "customer": {
    "first_name": "{{ order.shippingAddress.firstName }}",
    "last_name": "{{ order.shippingAddress.lastName }}",
    "email": "{{ order.email }}",
    "address1": "{{ order.shippingAddress.address1 }}",
    "address2": "{{ order.shippingAddress.address2 }}",
    "city": "{{ order.shippingAddress.city }}",
    "state": "{{ order.shippingAddress.provinceCode }}",
    "zip": "{{ order.shippingAddress.zip }}",
    "country": "{{ order.shippingAddress.countryCodeV2 }}"
  }
}
```

> **Residential address.** `residential_address_confirmed: true` is only
> correct because the Hemp Voice checkbox wording includes "I confirm the
> address provided is my residential address." If a store uses different
> wording that does not confirm residence, set this field to `false`.

> **Consent timestamp.** The backend records `order.createdAt` as the best
> available authorization timestamp; it does not fabricate precision.

Name the workflow **Hemp Voice — send authorized orders** and turn it on.

## Backend responses

| HTTP | Body `status` | Meaning |
| --- | --- | --- |
| 201 | `accepted` | Authorization stored and queued for forwarding. |
| 200 | `duplicate` | Order already processed — safe no-op on Flow retries. |
| 200 | `ignored_no_consent` | No affirmative consent — nothing stored. |
| 400 | — | Payload invalid (field names listed, values never echoed). |
| 401 | — | Missing/invalid integration credential. |
| 429 | — | Store exceeded its rate limit; Flow retries later. |
| 503 | — | Hemp Voice intake disabled (`HEMP_VOICE_ENABLED=false`). |

Duplicate Flow runs or retries are harmless: the backend is idempotent on
`(store, order_id)` and forwards each authorization downstream at most once.

## Alternative integration without Flow HTTP

If the store's plan does not include the Send HTTP request action:

1. **Middleware relay (recommended):** a small trusted service owned by the
   merchant (or Hemp Voice, with the merchant's Shopify credentials) reads
   paid orders via the Shopify Admin API on a schedule, filters on the
   `hemp_voice_consent` attribute, and POSTs the same JSON body to
   `/api/v1/shopify/orders` with the store's credential.
2. **Manual/assisted export:** on low volume, the merchant exports consented
   orders and an operator submits them through the same authenticated
   endpoint.

Never place the integration credential in theme Liquid, storefront
JavaScript, or anywhere a customer's browser can read it.

## Verifying the connection

1. Place a test order with the checkbox **checked** → Flow run succeeds and
   the backend returns `201 accepted` (visible in the Flow run log).
2. Re-run the workflow for the same order → `200 duplicate`.
3. Place a test order with the checkbox **unchecked** → the condition stops
   the workflow; nothing is sent.
