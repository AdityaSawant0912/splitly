# PRD 005 — Plan

1. `npm i mongodb` (only dependency; wire protocol is not hand-rollable).
2. `serve.js` → export `handler({ receipts, root })` for tests; when run directly, connect with `MONGODB_URI` (db from the URI path), collection `receipts`, listen. `npm start` = `node --env-file-if-exists=.env serve.js`.
3. API routes + validation in `serve.js`.
4. `test/api.test.js` — handler against an in-memory fake collection (validation, round-trip); one live round-trip against MongoDB when `MONGODB_URI` is set, cleaning up after itself.
5. Client (`src/app.js`): `S.share`, `?r=` load, debounced PUT in `save()`, Share link button, sync status.
6. Headless two-profile check.
