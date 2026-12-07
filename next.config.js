// Split pages stay out of search results; robots.txt lets agents fetch them (a user pastes the link).
export default {
  headers: () => [{ source: "/s/:id", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }],
};
