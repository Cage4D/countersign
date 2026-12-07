import { notFound } from "next/navigation";
import { KeyCardHarness } from "./harness.tsx";

/** Dev-only harness for the key card worker (e2e). Not served in production builds. */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <KeyCardHarness />;
}
