# nextjs-declarative-webmcp

A Next.js 16 / React 19 booking page whose forms are **declarative WebMCP tools**: AI agents in the browser call them as typed tools instead of scraping the page. It also covers the React and Server Action gotchas you hit along the way, and a small handler that fixes them.

**Live demo:** https://webmcp-booking-demo.vercel.app (Chrome 149–162 works without a flag thanks to an origin-trial token)
**Demo video (28s):** [docs/agent-booking-demo.mp4](docs/agent-booking-demo.mp4). Gemini checks a slot, gets a conflict with alternatives, then books 10:30 after the user clicks Confirm.
**Blog post:** [blog.nazrulkabir.com](https://blog.nazrulkabir.com/)

> WebMCP is experimental (Chrome origin trial, Edge behind a flag). Expect the API to change.

## What's in it

A fake physiotherapy clinic with two forms:

| Tool | Form behaviour | Why |
|---|---|---|
| `check_availability` | Read-only, uncontrolled inputs, `toolautosubmit` | Safe for the agent to run on its own |
| `book_appointment` | Controlled inputs, **no** autosubmit | The agent fills it, the user reviews and clicks Confirm |

Both use Server Actions (`useActionState`), and both return structured JSON to the agent: free slots, validation errors, or a conflict with three alternative slots.

```tsx
<form
  action={formAction}
  onSubmit={agentSubmit((fd) => checkAvailability(idle, fd), { onAgentResult: setAgentResult })}
  toolname="check_availability"
  tooldescription="Lists free appointment slots for a physiotherapy service on a given weekday. Read-only: does not book anything."
  toolautosubmit=""
>
```

## Gotchas (tested in Chrome 153 and Edge 158)

| # | Gotcha | Fix |
|---|---|---|
| 1 | `toolautosubmit={true}` (or bare `toolautosubmit`) is **silently dropped** by React. React removes boolean values from attributes it doesn't know, unless they start with `data-` or `aria-` | `toolautosubmit=""` |
| 2 | `toolautosubmit="false"` **still autosubmits**. The browser only checks that the attribute is present | `toolautosubmit={readOnly ? "" : undefined}` |
| 3 | A plain Server Action form returns an **error to the agent**. React's `action` calls `preventDefault()`, and the browser then reports a site programming error because `respondWith()` was never called | Use the `agentSubmit()` handler below |
| 4 | Placeholder `<option value="">Choose…</option>` shows up as a valid `""` value in the tool schema | Leave it out of tool forms, or reject `""` on the server |
| 5 | TypeScript rejects the `tool*` attributes in JSX | [`webmcp.d.ts`](webmcp.d.ts) module augmentation |
| 6 | `toolactivated` fires on `window` in Chrome 153 but on `document.modelContext` in newer builds | Listen on both |

Things that just work: agent fills update controlled inputs (`useState`), and tools register straight from the server-rendered HTML before hydration.

## The handler

[`app/agent-submit.ts`](app/agent-submit.ts): humans go through the Server Action as usual, and agent submits get the action's result through `respondWith()`.

```ts
export function agentSubmit<R>(
  run: (fd: FormData) => Promise<R>,
  hooks: { onAgentResult?: (r: R) => void; onHumanSubmit?: () => void } = {},
) {
  return (e: FormEvent<HTMLFormElement>) => {
    const native = e.nativeEvent as SubmitEvent;
    if (!native.agentInvoked || typeof native.respondWith !== "function") {
      hooks.onHumanSubmit?.();
      return; // human (or no respondWith support): React runs the Server Action
    }
    e.preventDefault(); // also stops React's form action
    const result = run(new FormData(e.currentTarget, native.submitter));
    native.respondWith(result); // synchronously, inside the event
    result.then(hooks.onAgentResult);
  };
}
```

## Run it

```bash
npm install
npm run build
npm start            # http://localhost:3100
```

To expose the tools in your browser, turn on WebMCP:
- **Chrome:** `chrome://flags/#enable-webmcp-testing`
- **Edge:** `edge://flags/#enable-webmcp-testing`

### Automated checks

`agent-checks.mjs` launches a headless browser, acts as the agent over the DevTools Protocol `WebMCP` domain, and prints a PASS/FAIL table. Restart the server between runs, because bookings live in memory.

```bash
npm run check          # Edge (default on Windows)
npm run check:chrome   # Chrome; set CHROME_PATH if it isn't found
```

`/lab` holds the test-only variants (`toolautosubmit={true}`, a Server Action form without the handler). It and `/api/stats` are turned off on Vercel, so a public deploy never shows what visitors type.

### Try it with a real agent

1. Install the **Model Context Tool Inspector** extension (Chrome Web Store; in Edge, allow extensions from other stores).
2. Paste a free Gemini API key from Google AI Studio into the extension.
3. Open the demo and ask: *"Book a follow-up for Alex Virtanen, alex@example.com, next Wednesday at 10:00."* 10:00 is always taken, so watch whether the agent offers the alternatives.

## Deploying your own copy

Register a Chrome origin-trial token for your own URL and set it as `WEBMCP_ORIGIN_TRIAL_TOKENS`. See [docs/DEPLOY.md](docs/DEPLOY.md). Tokens are tied to one origin, so the token in the live demo won't work on your domain.

## Results

The full test log, cross-browser table, real Gemini runs and source checks are in [docs/RESULTS.md](docs/RESULTS.md).

## License

[MIT](LICENSE)
