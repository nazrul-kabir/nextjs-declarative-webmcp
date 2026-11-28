import { connection } from "next/server";
import { stats } from "@/lib/clinic";

// Test hook: how many times each Server Action ran.
export async function GET() {
  await connection();
  return Response.json(stats());
}
