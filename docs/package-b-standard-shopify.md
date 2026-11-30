# Package B — Standard Shopify installation (Liquid snippet)

Audience: stores **not** on Shopify Plus. Shopify's hosted checkout cannot be
modified on these plans, so the consent checkbox lives on the **cart page**
and is saved as a cart attribute that persists to the completed order.

## 1. Install the snippet

1. In Shopify admin: **Online Store → Themes → … → Edit code**.
2. Under **Snippets**, click **Add a new snippet**, name it
   `hemp-voice-consent`, and paste the contents of
   [`shopify-app/snippets/hemp-voice-consent.liquid`](../shopify-app/snippets/hemp-voice-consent.liquid).
3. Render it **inside your main cart form**, above the checkout button.

   - **Online Store 2.0 themes (Dawn and similar):** edit
     `sections/main-cart-footer.liquid` (or `main-cart-items.liquid`,
     whichever contains `<form action="{{ routes.cart_url }}" …>`), and add
     inside the form, before the checkout button:

     ```liquid
     {% render 'hemp-voice-consent',
        version: 'v1',
        message_url: '/pages/hemp-voice-message',
        disclosure_url: '/pages/privacy-policy' %}
     ```

   - **Vintage themes:** edit `templates/cart.liquid` or
     `sections/cart-template.liquid` and add the same line inside the cart
     `<form>`.

4. Save and preview.

## 2. Cart layout compatibility

- **Full cart page:** fully supported. The hidden `no` input plus the
  checkbox guarantee an explicit value is submitted; the inline script also
  syncs the choice instantly via `/cart/update.js`.
- **Cart drawers / mini-carts:** render the snippet inside the drawer's form
  section if your theme has one. The instant AJAX sync means the choice is
  captured even when the drawer never performs a full form submit. If your
  drawer cannot render snippets, the checkbox only appears on the full cart
  page — link "View cart" prominently, and document to customers that opting
  in happens on the cart page.
- **Accelerated checkout buttons on product pages ("Buy it now",
  wallet express buttons):** these skip the cart entirely, so no consent can
  be captured. Such orders carry no attribute and are safely treated as
  **no consent**. This is a platform limitation on non-Plus plans; the
  supported fallback is the cart-page checkbox (and, if desired, a
  post-purchase email asking the customer to opt in through a separate
  mechanism — not part of this integration).
- **Stale values:** unchecking writes an explicit `no` immediately, and
  completing or abandoning a checkout clears the cart attributes with the
  cart, so an old `yes` never bleeds into a new, unconsented order.

## 3. Behavior guarantees

- Unchecked by default; never preselected.
- Optional and non-blocking — checkout proceeds regardless.
- If the AJAX attribute save fails, the checkbox visually reverts: the
  customer is never shown as authorized unless the value was actually saved.
- No external JavaScript libraries; styles are scoped to
  `.hemp-voice-consent` and won't fight the theme.

## 4. Connect Shopify Flow

Shopify Flow is included on Shopify, Advanced, and Plus plans. Follow
[shopify-flow-setup.md](./shopify-flow-setup.md). On plans where the Flow
**Send HTTP request** action is unavailable, use the alternative integration
described in that document — never put credentials in theme code.

## 5. End-to-end testing checklist

- [ ] Snippet renders on the cart page without breaking theme styling.
- [ ] Checkbox unchecked by default.
- [ ] Checking it, then viewing `/cart.js`, shows
      `"hemp_voice_consent":"yes"`.
- [ ] Unchecking it updates `/cart.js` to `"no"`.
- [ ] Completed consented order shows `hemp_voice_consent: yes` in the order's
      **Additional details**.
- [ ] Flow (or the alternative integration) delivers the order to the backend
      (`201 accepted`).
- [ ] Unconsented order results in no backend submission.
- [ ] Drawer cart and "Buy it now" paths behave as documented in §2.
