# Assumptions — `quotelens-web`

1. **`src/api/types.ts` exports:** `types.ts` mirrors `contracts/contracts/schema.ts` verbatim, with `export` added to each `type` declaration so TypeScript modules can import them under `isolatedModules: true`.
2. **Mock default:** `VITE_USE_MOCKS` defaults to `true` (anything other than `"false"` uses mocks) so the frontend works standalone offline out of the box.
3. **Storage:** Cases and theme preference are stored in `localStorage` behind `src/state/storage.ts` with schema versioning and `try/catch` corruption recovery.
4. **Framer Motion:** Using `framer-motion` (`^15.0.2`) with `MotionConfig reducedMotion="user"` so `prefers-reduced-motion` is respected globally.
5. **Explain mock fixture:** `contracts/fixtures/` provides `analyze.request.v1.json`, `analyze.result.v1.json`, `analyze.request.v2.json`, `analyze.result.v2.json`, `extract.response.json`, and `draft.response.json`. `explain` mock responses are defined in `src/api/mock.ts` per section 4 of `02_DISHA_frontend_prompt.md` (4-bullet v1, 3-bullet v2).
