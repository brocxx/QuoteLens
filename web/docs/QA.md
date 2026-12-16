# Web QA report

Numbers below come from the commands shown, run on 2026-12-16.

## Lighthouse 13.8.0 on the live deployment (https://quotelens-bice.vercel.app)

| Route | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| `/` | 96 | 100 | 100 | 100 |
| `/new` | 96 | 100 | 100 | 100 |
| `/cases` | 96 | 100 | 100 | 100 |

Headless Chromium, Lighthouse's default mobile emulation. Pages that need a saved case (verify,
decision, approval) cannot be opened by Lighthouse's fresh profile; axe covers them below.

## Automated browser tests (`npm run test:e2e`)

- `happy-path.spec.ts`: landing → intake → verify → decision → draft → approve → reply → stable, at
  1440 px and on a 390 px phone, failing on any console error. Also run against the live deployment
  (Vercel + Render, live Gemini extraction and Lyzr drafting): passed on desktop and a Pixel 7 profile.
- `verify-guards.spec.ts`: a blank grade blocks calculating; switching back to "Exact" restores the
  extracted value; "Edit inputs" keeps what was verified.
- `accessibility.spec.ts`: axe (WCAG 2.0 / 2.1 A and AA) on landing, intake, verify, decision, message
  approval, audit view and cases, in light and dark themes, with 0 violations; plus a keyboard-only test.
- `screenshots.spec.ts` (`SCREENSHOTS=1`): regenerates `docs/screenshots/` (1440 px and 390 px).

`E2E_REAL_API=1` runs the happy path against a local backend; `E2E_PORT` runs the suite beside an open
dev server.

## Accessibility and design notes

- Colour tokens meet WCAG AA (4.5:1) for text in both themes; filled buttons use a deeper accent so
  white text stays readable.
- Below the `md` breakpoint the verification view stacks one supplier per card.
- Respects `prefers-reduced-motion`; every control is reachable by keyboard.

Not yet done: testing on Safari, Firefox and physical low-end phones, and a native-speaker review of the
Hindi and Kannada text.
