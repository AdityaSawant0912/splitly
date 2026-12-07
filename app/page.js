import Home from "@/components/Home";
import { APP_URL } from "@/lib/config";

export default function Page() {
  return <Home appUrl={APP_URL} />;
}
