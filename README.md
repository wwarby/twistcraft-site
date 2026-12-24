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

## Tests

`npm install`, `bundle exec jekyll build`, then:

- `npm run test:static`: reads `_site/` (no browser). All 174 pages: lang/dir, title, description, one h1,
  canonical, hreflang set and targets, Open Graph, JSON-LD, links, images and alt, ids, labels, no leftover
  placeholders, no "Rubik"/Claude/"free forever"; sitemap, robots, 404, icons, CSS fonts, image weights.
- `npm run test:e2e`: Playwright against a local server that behaves like GitHub Pages
  (`tests/support/server.mjs`); off-site requests are answered locally (analytics, Turnstile stub, contact
  endpoint). Every page loads with no script, console or network errors; hero and Learn cubes (every method
  ends solved); tabs and keyboard; language detection and menu; support form (validation, attachments,
  every server and network failure, no double post); reduced motion, no JavaScript, right-to-left;
  320-1920 px layout; axe accessibility (WCAG 2.1 AA).
- Projects: chromium, firefox, webkit, mobile-chrome (Pixel 7), mobile-safari (iPhone 14), tablet (iPad).
  `PW_ONLY=chromium,mobile-chrome npx playwright test` runs a subset; `npx playwright install` fetches browsers.
- The full 174-page sweep runs on chromium and mobile-chrome; other browsers sample nine languages.
