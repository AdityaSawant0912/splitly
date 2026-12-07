// The share id is the only key to a shared receipt, so it must be unguessable: 128 random bits, base64url.
export const SHARE_ID = /^[A-Za-z0-9_-]{22,64}$/;
export const newShareId = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
// ponytail: not crypto.randomUUID — that's missing on plain-http LAN hosts. Collisions irrelevant at receipt scale.
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
