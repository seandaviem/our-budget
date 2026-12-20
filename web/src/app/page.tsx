import { redirect } from "next/navigation";

// Signed-out visitors are sent to /sign-in by the proxy; everyone else lands on the dashboard.
export default function Home() {
  redirect("/dashboard");
}
