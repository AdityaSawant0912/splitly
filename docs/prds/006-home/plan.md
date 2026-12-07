# PRD 006 — Plan

1. `index.html`: top bar with home link; `#home-view`; existing UI wrapped in `#receipt-view`. Remove edit-view "Load demo" / "Start new receipt" (home owns those).
2. `src/app.js`: state gets `share` (id, always set except demo) + `shared` (bool). Storage `splitly:r:<id>`, `splitly:demo`, `splitly:recent`. Push only when `shared`.
3. Router at boot: `?r=` → open, `?demo` → example, else home. Navigation is plain links (back button works).
4. `migrateV1()`.
5. Headless checks for each acceptance line; caveman review; fix.
