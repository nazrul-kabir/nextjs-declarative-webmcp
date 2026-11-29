import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { testHooksEnabled } from "@/lib/test-hooks";
import { LabForms } from "./lab-forms";

// Test-only variants for the blog post's checks. Off on Vercel unless DEMO_TEST_HOOKS=1.
export default function Lab() {
  return (
    <Suspense>
      <LabGate />
    </Suspense>
  );
}

async function LabGate() {
  await connection(); // decide per request, not at build time
  if (!testHooksEnabled()) notFound();
  return <main><h1>Lab</h1><LabForms /></main>;
}
