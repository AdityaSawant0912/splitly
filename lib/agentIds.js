// Runs in Node and the browser (the patch engine is shared), so only global crypto/btoa.

// 16 URL-safe characters, 96 random bits. The id is the only key to a split.
export const SPLIT_ID = /^[A-Za-z0-9_-]{16}$/;
export const newSplitId = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12))))
    .replaceAll("+", "-")
    .replaceAll("/", "_");

export function slugify(name, fallback) {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return s || fallback;
}

// "chirag", then "chirag-2", "chirag-3"…
export function uniqueSlug(name, taken, fallback) {
  const base = slugify(name, fallback);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

export const PALETTE = [
  "#e4572e", "#2f6fde", "#1a9a6b", "#c27c00", "#9b4dca", "#d13f7a", "#0f8b8d", "#6b7a1f", "#b5531f", "#4b5bd6",
  "#2e8b57", "#a0522d", "#7a4bd1", "#c2185b", "#00838f", "#827717", "#d84315", "#3949ab", "#558b2f", "#6d4c41",
];
export const colorAt = (i) => PALETTE[i % PALETTE.length];
