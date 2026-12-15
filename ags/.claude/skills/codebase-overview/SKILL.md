---
name: codebase-overview
description: How to locate code in this AGS shell without exploring — use before touching any widget, service or style you haven't opened this session.
---

# Locating code in the AGS shell

1. Grep `FEATURE_MAP.md` for the feature: `grep -n -A30 '### `cc.wifi`' FEATURE_MAP.md`
   (IDs: `core.*`, `svc.*`, `bar.*`, `cc.*`, `notif.*`, `toasts`, `osd`, `launcher`, `files`,
   `clipboard`, `wallpapers`, `shot.*`, `overview.*`, `desktop.*`, `dock.*`, `ui.review`,
   `ext.hypr.*`; the full list is the table under `## 0. Index`).
   The section lists **Code**, **Style** and **Touches** — open only those. Anchors are names
   (functions, selectors, section comments), never line numbers: grep for them.
2. For visuals, grep `DESIGN.md` for the topic (color roles, state layers, on-state rule, motion,
   desktop grid, gotchas) and read just that section.
3. Data flow: services in `service/` expose state → widgets in `widget/` bind it → styles in
   `styles/_<widget>.scss` using `colors` + `tokens` + `mixins`.
4. If the map is wrong or missing a feature you changed, update its section in `FEATURE_MAP.md`.
