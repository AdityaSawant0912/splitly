// Any path no other route matches: a real HTTP redirect home (works without JavaScript, for people and fetch tools).
const home = (request) => Response.redirect(new URL("/", request.url), 307);
export const GET = home;
export const HEAD = home;
