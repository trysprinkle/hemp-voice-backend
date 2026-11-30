# Package A — Shopify Plus installation (Checkout Blocks)

Audience: Shopify Plus merchants (e.g. **Sprinkle**). Uses the existing
**Checkout Blocks** app functionality in the checkout editor — no custom
checkout UI extension, no public Hemp Voice app, and no app-store review.

## 1. What you need

- Shopify Plus store with checkout extensibility enabled.
- The [Checkout Blocks](https://apps.shopify.com/checkout-blocks) app (free
  tier is sufficient for one custom field).
- Your Hemp Voice **integration credential** (`hv_live_…`) — issued by the
  Hemp Voice administrator, shown once. Store it in a password manager.
- Published pages for the **full advocacy message template** and the
  **privacy disclosure** (e.g. `/pages/hemp-voice-message` and
  `/pages/privacy-policy`).

## 2. Add the consent checkbox in the checkout editor

1. In Shopify admin, go to **Settings → Checkout → Customize** to open the
   checkout editor on your live checkout profile (use a draft profile first
   if you prefer to stage the change).
2. Click **Add app block** and choose **Checkout Blocks → Checkbox**
   (a "custom field — checkbox" block).
3. Place the block in a supported section — recommended: below the shipping
   address in the **Information/Shipping** step, or above the **Pay now**
   button.
4. Configure the block **exactly** as follows:

   **Heading**

   > Help Protect Hemp Access

   **Checkbox label**

   > I authorize this store to use my contact information and residential
   > address to send the disclosed hemp advocacy message on my behalf to my
   > U.S. senators and representative. I confirm the address provided is my
   > residential address.

   **Supporting text** (rich text / caption field; add the two links)

   > Optional. Your information will be securely shared with our advocacy
   > service to deliver the message you authorize. Your purchase is not
   > affected by your choice. [Read the full message](https://YOUR-STORE/pages/hemp-voice-message) · [Privacy disclosure](https://YOUR-STORE/pages/privacy-policy)

5. Configure the saved value:
   - **Attribute/metafield key:** `hemp_voice_consent`
   - **Save to:** order attribute (preferred) or order metafield — if your
     Checkout Blocks version only supports metafields, note the namespace/key
     and adjust the Flow condition and body accordingly.
   - **Value when checked:** `yes`
   - **Value when unchecked:** `no` (or leave the attribute absent — both are
     treated as "no consent" by the backend)
   - **Default state: unchecked.** Never preselect it.
   - **Required: off.** The checkbox must never block checkout.
6. Add a second hidden/static field (or configure the block's "additional
   attribute" option) with key `hemp_voice_consent_version` and value `v1`,
   matching the disclosure version the Hemp Voice administrator assigned to
   your store. If your Checkout Blocks tier cannot add a second attribute,
   skip it — the backend falls back to the version registered for your store.
7. **Save** the checkout profile.

## 3. Verify the attribute persists

1. Place a test order with the checkbox **checked**.
2. Open the order in Shopify admin → the **Additional details** section must
   show `hemp_voice_consent: yes`.
3. Place a second test order with the checkbox **unchecked** and confirm the
   attribute is `no` or absent.

Only an explicit `yes` is ever treated as authorization.

## 4. Accelerated checkout compatibility

Test each wallet you have enabled (Shop Pay, Apple Pay, Google Pay, PayPal):

- **Shop Pay (full checkout):** renders checkout blocks — verify the checkbox
  appears and the attribute persists.
- **Wallet express buttons from product/cart pages** may skip the step where
  the block renders. If the attribute is absent from such an order, the
  backend treats it as **no consent** — customers are never enrolled by
  default. This is the correct, safe behavior; no action required.
- Never infer consent for orders missing the attribute.

## 5. Connect Shopify Flow

Follow [shopify-flow-setup.md](./shopify-flow-setup.md) using your
integration credential.

## 6. End-to-end testing checklist

- [ ] Checkbox renders in checkout, unchecked by default.
- [ ] Checking is optional; checkout completes either way.
- [ ] Order placed with checkbox checked shows `hemp_voice_consent: yes` on
      the order.
- [ ] Flow run log shows `201` with `"status":"accepted"`.
- [ ] Hemp Voice admin dashboard shows the opt-in under your brand.
- [ ] Re-running the Flow action for the same order returns `duplicate` and
      creates no second downstream submission.
- [ ] Order placed without consent triggers no Flow HTTP request.
- [ ] Each enabled accelerated checkout path tested (see §4).
- [ ] Integration credential stored only in Flow's HTTP header — never in
      theme code or anywhere customer-visible.
