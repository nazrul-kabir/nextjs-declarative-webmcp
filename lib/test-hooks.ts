import "server-only";

/**
 * Test-only routes (/lab, /api/stats) are on locally and OFF on Vercel,
 * so a public deployment never exposes what visitors typed into the forms.
 * Set DEMO_TEST_HOOKS=1 on a preview deployment to run the checks against it.
 */
export function testHooksEnabled() {
  return process.env.DEMO_TEST_HOOKS === "1" || !process.env.VERCEL;
}
