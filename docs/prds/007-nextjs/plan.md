# PRD 007 — Plan

1. `npm i next react react-dom`; scripts `dev`/`build`/`start`/`test`.
2. Move `src/split.js` + fixture → `lib/`. `lib/receiptApi.js` (pure handlers), `lib/db.js` (cached MongoClient).
3. `app/api/receipts/[id]/route.js` → thin wrapper over `receiptApi`.
4. Port `index.html` CSS → `app/globals.css`; layout with `next/font`, header link.
5. Port `src/app.js` → client components: `Home`, `SplitApp` (state, storage, sync), `SplitView`, `EditView`. `lib/store.js` for sanitize + localStorage.
6. `next.config.mjs` redirects for `?r=` / `?demo`.
7. Delete `index.html`, `src/`, `serve.js`.
8. Re-run headless checks against `next start`; caveman review; fix.
