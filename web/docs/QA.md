# Web QA report (2026-12-13)

All numbers below were produced by the commands shown, on the production build (`npm run build`,
served by `vite preview`) or the dev server with the mock API layer.

## Lighthouse 13.8.0 (Playwright Chromium 1259, headless, default mobile emulation)

| Route | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| `/` | 83 | 100 | 100 | 91 -> robots.txt added |
| `/new` | 89 | 100 | 100 | 91 -> robots.txt added |
| `/cases` | 97 | 100 | 100 | 91 -> robots.txt added |
| `/styleguide` | 88 | 100 | 100 | 91 -> robots.txt added |

Accessibility started at 95-96: white text on the dark-mode accent `#2997FF` (3.0:1) and dark danger
`#FF453A` (3.4:1). Filled buttons now use `--accent-fill` / `--danger-fill`, and small coloured text uses
`--*-text` tokens chosen for at least 4.5:1 on plain and tinted backgrounds in both themes. The brand
colours from the brief are unchanged for fills, borders, icons and charts. Home performance is held back
by total blocking time from the 426 KB main bundle (React, router, Framer Motion) under Lighthouse's
4x CPU throttling; cumulative layout shift is 0 on every route and all routes are lazy-loaded.

Routes that need a saved case (verify, decision, approval) cannot be opened by Lighthouse's fresh
profile, so they are covered by axe below.

## Automated checks in `e2e/` (`npm run test:e2e`)

- `happy-path.spec.ts`: landing -> intake -> verify -> decision -> draft -> approve -> reply -> stable, at
  1440 px and 390 px, failing on any console error. `E2E_REAL_API=1` runs it against the real backend.
- `accessibility.spec.ts`: axe (WCAG 2.0/2.1 A and AA) on landing, intake, verify, decision, message
  approval, audit drawer and cases, in light and dark themes: 0 violations. Plus a keyboard-only test
  (Tab to "Compare quotes", Enter, sample chip, `?` help dialog, Escape).
- `screenshots.spec.ts` (`SCREENSHOTS=1`): regenerates `docs/screenshots/`.

## Visual QA (screenshots in `docs/screenshots/`, 1440 / 768 / 390 px, light + dark)

Fixed during review:
- Verify table at 390 px squeezed seven columns into the screen; below `md` each supplier is now a
  stacked card with field labels.
- The "worst case of the pick" dashed marker on both interval strips was positioned as a percentage of the
  whole card instead of the bar track, so it missed the pick (sat near ₹64 instead of ₹65).
- Axis ticks read ₹65.3 / ₹66.5 / ₹67.8; they now use round steps (₹62, ₹64 ... ₹72).
- Landing strip wrapped "Supplier A" onto two lines.

Checked against the brief's banned list: no purple/pink gradients (one blue mesh on the landing hero
under 12% opacity, as allowed), no neon glow, no emoji, no circle-icon feature cards (custom SVG line
illustrations), no "Welcome back", lorem ipsum, testimonials, logos or confetti, and no "AI-powered" /
"leverage" copy (`grep` over `src/`).

Not done: a review by a person on real phones, and Hindi / Kannada text review by native speakers.
