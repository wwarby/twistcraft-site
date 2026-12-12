# Twistcraft website

The marketing site for [Twistcraft](https://twistcraft.wwarby.com), a 3x3 cube solver, tutor and
timer for iPhone, iPad and Mac. Plain Jekyll on GitHub Pages, mirroring the Rainbow
Yatzy site: one `_data/i18n/<code>.yml` per language, `{app}`-style placeholders filled from
`_config.yml`, hreflang alternates and a sitemap for every enabled language.

- `assets/js/cube3d.js`: a dependency-free CSS 3D cube that plays full notation.
- `_data/demo.yml`: a real cube from the app's engine (its near-optimal and proven optimal
  solutions, and the same cube solved with each method). Regenerate it with the engine, never by hand.
- `scripts/test-methods.cjs`: plays every method on the page's cube and checks it ends solved.
- `scripts/icons.py <icon-1024.png>`: favicons, Apple touch icon and header marks from the app icon master.
- `scripts/og.html`: source of `assets/img/og.png`.
- `scripts/new-language.sh <code>`: page stubs for a new language. `scripts/check-i18n.py [code…]`
  checks every language against `en.yml` (keys, placeholders, HTML, text left in English).
- `contact-worker/`: the support back end, a Cloudflare Worker at `twistcraft-api.wwarby.com`.
  `POST /contact` takes the support page's form (`_includes/contact-form.html`, `assets/js/contact.js`,
  invisible Turnstile); `POST /app` takes the apps' in-app form (JSON, `X-App-Token` header, optional
  screenshot). Both email the support inbox through Resend with the sender as Reply-To, so the address is
  never published. Tests: `node --test` in that folder. Deploy: `npx wrangler deploy` there; secrets
  `TURNSTILE_SECRET` and `RESEND_API_KEY` (`npx wrangler secret put`).

Local preview: `bundle install && bundle exec jekyll serve`.
