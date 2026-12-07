// /s/ stays fetchable so an agent can read a split link a user pastes; split pages carry noindex instead.
export default function robots() {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/"] } };
}
