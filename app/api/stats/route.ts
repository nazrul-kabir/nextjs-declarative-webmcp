import { connection } from "next/server";
import { stats } from "@/lib/clinic";
import { testHooksEnabled } from "@/lib/test-hooks";

// Test hook: how many times each Server Action ran. Off on Vercel unless DEMO_TEST_HOOKS=1.
export async function GET() {
  await connection();
  if (!testHooksEnabled()) return new Response("Not found", { status: 404 });
  return Response.json(stats());
}
