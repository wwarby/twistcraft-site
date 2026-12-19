# Usage analytics: twistcraft.wwarby.com (site ID `twistcraft-site`)

Anonymous counts go to `https://i.wwarby.com` through its site script, loaded only in production builds. It sends nothing on localhost, non-https, automated browsers or with Global Privacy Control on, and the privacy page has an opt-out link.

| Event | When | Properties |
|---|---|---|
| `page_view` | a page loads | path, title, width class, referrer host, UTM |
| `page_leave` | the page is left | visible time, scroll bucket |
| `store_click` | the App Store badge is clicked | store (`appstore`), placement (`hero`, `footer`) |
| `outbound_click` | an external link is clicked | host |
| `support_click` | a `mailto:` link is clicked | none |
| `form_submit` | the support form is submitted | form (`contact`) |

The 404 page declares `analytics_page: not_found`. The App Store link carries `ct=twistcraft-site-<placement>` (plus `pt=` once `store.provider_token` is set in `_config.yml`) so App Store Connect shows which button sent each install.
