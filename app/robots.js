export default function robots() {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/s/", "/r/", "/api/"] } };
}
