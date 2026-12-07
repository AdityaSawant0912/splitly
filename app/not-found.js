import { redirect } from "next/navigation";

// Unknown pages go home instead of a dead end. API routes return their own JSON 404s.
export default function NotFound() {
  redirect("/");
}
