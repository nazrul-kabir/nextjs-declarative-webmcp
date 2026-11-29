# Declarative WebMCP in Next.js: test results

**Setup:** Next.js 16.4.6, React 19.3.0, TypeScript 5.9.3, Chrome for Testing 153.0.8010.12 (headless). The "agent" is a Puppeteer script that calls tools through the Chrome DevTools Protocol `WebMCP` domain (`WebMCP.enable`, `invokeTool`, `toolResponded`). No real LLM agent was involved, so this tests the browser and React side only. All results were re-run on a freshly started server and reproduced.

**Demo app:** a physiotherapy clinic ("Kallio Physio") with two forms:
- `check_availability`: read-only, uncontrolled inputs, uses `toolautosubmit`
- `book_appointment`: controlled inputs, no autosubmit (the user confirms)

## Results

| # | Check | Result | What happened |
|---|---|---|---|
| 1 | `toolautosubmit` in JSX | ⚠️ Gotcha | `toolautosubmit={true}` (or bare `toolautosubmit`) is **dropped** from the server HTML and the hydrated DOM. The tool's `annotations.autosubmit` is then missing. Dev builds log *"Received \`true\` for a non-boolean attribute \`toolautosubmit\`"*. Production builds drop it silently. `toolautosubmit=""` works. See "Why React drops it" below. |
| 2 | TypeScript | ✅ With augmentation | Without it: 8 TS2322 errors (unknown JSX attributes) and 3 TS2339 errors (`agentInvoked`/`respondWith` missing on `SubmitEvent`). A 35-line `webmcp.d.ts` module augmentation fixes all of them. Typing it as `toolautosubmit?: ""` also blocks the boolean mistake at compile time. |
| 3 | Controlled inputs | ✅ Pass | The agent's fill updated React state (`useState`) for text, email, date and select fields. The values survived a forced re-render. `:tool-form-active` and `:tool-submit-active` both matched while the form waited for the user. |
| 4a | `respondWith` + Server Action | ✅ Pass (with handler) | `onSubmit` checks `nativeEvent.agentInvoked` → `preventDefault()` → `respondWith(action(formData))`. The agent got structured JSON: free slots, a weekend error, and a conflict with 3 alternative slots. The Server Action ran exactly once per call. Human submits still go through `useActionState`. |
| 4b | Server Action only, no handler | ❌ **Breaks** | React's form `action` calls `preventDefault()` internally. Chrome returns this to the agent: *"The site has a programming error: it called preventDefault() on the 'submit' event, without also calling respondWith() with the tool result"*. The action still ran and the UI updated, but the agent got an error. |
| 5 | Before hydration (JS off) | ✅ Partial | Both tools register straight from the server-rendered HTML. An agent call with JS off does a native POST, and the Server Action runs (progressive enhancement), but the agent gets an empty output (`[]`). Structured results need hydration. |

## Why React drops `toolautosubmit={true}`

React has an allowlist of real boolean attributes (`noValidate`, `disabled`, `required`, …). Only those render `true` as `name=""`. For any other attribute, React 19.3's `setValueForAttribute` removes boolean values unless the name starts with `data-` or `aria-`:

```js
case "boolean":
  var prefix = name.toLowerCase().slice(0, 5);
  if ("data-" !== prefix && "aria-" !== prefix) {
    node.removeAttribute(name);
    return;
  }
```

The server renderer has the same check, so the attribute is missing from both the server HTML and the client DOM. Rendered output:

| JSX | Rendered | Dev warning |
|---|---|---|
| `<form toolautosubmit={true}>` | `<form>` | yes |
| `<form toolautosubmit="">` | `<form toolautosubmit="">` | no |
| `<form toolautosubmit="true">` | `<form toolautosubmit="true">` | no |
| `<form toolautosubmit={false}>` | `<form>` | yes |
| `<form noValidate={true}>` (on the allowlist) | `<form noValidate="">` | no |
| `<my-form toolautosubmit={true}>` (custom element) | `<my-form toolautosubmit="">` | no |

**Second gotcha:** Chrome only checks whether the attribute is present. The tool's annotations were identical for every value:

| Attribute | `annotations` |
|---|---|
| `toolautosubmit=""` | `{"autosubmit":true}` |
| `toolautosubmit="true"` | `{"autosubmit":true}` |
| `toolautosubmit="false"` | `{"autosubmit":true}` ⚠️ |
| absent | none |

So `toolautosubmit={String(flag)}` turns autosubmit on even when `flag` is false. Use this pattern instead:

```diff
- <form toolautosubmit>                         // dropped by React
- <form toolautosubmit={String(isReadOnly)}>    // "false" still autosubmits
+ <form toolautosubmit={isReadOnly ? "" : undefined}>
```

## Extra findings

- **User-confirmed submits still count as agent submits.** A human-only submit fired with `agentInvoked: false`. On a no-autosubmit form, after the agent filled the fields, the user's own click on Send fired `agentInvoked: true`, and the `respondWith` result reached the agent (`status: "Completed"`).
- **Placeholder options leak into the schema.** `<option value="" disabled>Choose…</option>` shows up as `""` in the `enum` and as `{const:"", title:"Choose…"}` in `anyOf`, even with `hidden`. Either leave the placeholder out of tool forms or reject `""` on the server.
- **Labels become descriptions.** Fields without `toolparamdescription` get their `<label>` text ("Full name", "Service", "Time"). Date inputs get `format: "date"`, and Chrome appends *"(Dates MUST be provided in 'YYYY-MM-DD' format.)"* to the description.
- **Event target in Chrome 153.** `toolactivated` fired on `window`, not `document.modelContext`, and it fired **after** `submit` on an autosubmit form. `document.modelContext` exists on localhost (with `registerTool`, `getTools`, `executeTool`, `ontoolchange`) but didn't receive the event. Chrome's current docs say the event fires on `document.modelContext` and that `window.ontoolactivated`/`window.ontoolcancel` aren't supported from Chrome 156. Listen on both until 156 is the minimum.
- **Next.js CSS warning.** Turbopack's CSS parser warns *"'tool-form-active' is not recognized as a valid pseudo-class"*, but both rules end up in the built CSS. The warning is harmless.
- **Server Action hidden fields.** `$ACTION_REF_*`, `$ACTION_KEY` and similar inputs appear in the form's FormData. They don't appear in the derived schema, so the agent never sees them.
- **Automation needs the feature switched on at launch.** Chrome for Testing 153 worked with `WebMCP.enable` alone. Regular Edge 158 did not: `edge://flags` lives in the user's own profile, and Puppeteer starts a fresh one. `--enable-features=WebMCP` in the launch args fixes it. `WebMCP.enable` succeeds silently even when the feature is off, so "feature off" looks the same as "page has no tools".

## Cross-browser results (28 Nov 2026)

| | Chrome for Testing 153 (headless) | Edge 158.0.4370.45 (headless, `--enable-features=WebMCP`) | Google's JS polyfill (`webmcp-polyfill.js` + `webmcp-declarative.js`) on Le Petit Bistro, seen in Claude's built-in browser |
|---|---|---|---|
| Checks 1, 3, 4a, 4b, 5 | all pass | all pass, same values | not run (no access to the test app) |
| Check 1b: `toolautosubmit="false"` autosubmits | ✅ yes | ✅ yes: `annotations {"autosubmit":true}`, submitted with no click (`agentInvoked: true`), agent got `{booked:true}`. Absent attribute waited | — |
| Declarative tool registers | ✅ | ✅ | ✅ |
| Fills, waits for user, returns result | ✅ | ✅ | ✅ (via `document.modelContext.executeTool(toolObject, inputObject)`) |
| `SubmitEvent.agentInvoked` / `respondWith` | ✅ | ✅ | ❌ missing |
| `:tool-form-active` / `:tool-submit-active` | ✅ | ✅ (`CSS.supports` true) | ❌ "unsupported" |
| `toolactivated` fires on | `window` | `document.modelContext` only | `document.modelContext` |

**Correction (29 Nov):** the third column was first labelled as native WebMCP in Claude's built-in browser via an origin-trial token. It isn't. The bistro page loads Google's polyfill (`getTools` is plain JS, not `[native code]`). Claude's built-in browser (Electron, Chromium 156) has no native WebMCP, with or without a token: on our deployed demo with a valid token, `document.modelContext` stays undefined. The column describes the polyfill.

Takeaway for the post: listen on `document.modelContext` (and `window` only for pre-156 builds). Don't assume `respondWith` exists wherever declarative tools work: Google's polyfill registers form tools but has no `agentInvoked`/`respondWith`. Feature-detect `typeof e.respondWith === "function"`, as `agentSubmit()` already does.

## Live demo

**https://webmcp-booking-demo.vercel.app** (Vercel project `webmcp-booking-demo`, team `nazrul-kabirs-projects`, deployed 29 Nov 2026).
Checked in a browser: both tool forms render (`check_availability` autosubmits, `book_appointment` doesn't), the demo notice shows, `/api/stats` returns 404, and `/lab` has no test forms.

**Chrome origin-trial token (29 Nov):** registered for `https://webmcp-booking-demo.vercel.app`, feature `WebMCP`, expires 30 Mar 2027. Set as `WEBMCP_ORIGIN_TRIAL_TOKENS` in Vercel. It's sent as both an `Origin-Trial` header and a `<meta>`.

Verified in Chrome for Testing 153 with **no WebMCP flag** and `--disable-field-trial-config` (CfT otherwise turns WebMCP on by default through its testing config). The Vercel hostname was mapped to a local HTTPS copy of the same build, so the token's origin matched:

| Run | `document.modelContext` | Tools | `respondWith` |
|---|---|---|---|
| Token origin, header + meta | ✅ native | `book_appointment`, `check_availability` | ✅ |
| Token origin, meta only (header stripped) | ✅ native | both | ✅ |
| localhost, no valid token | ❌ | — | ❌ |
| Token origin + `--disable-features=WebMCP` | ❌ | — | ❌ |

`executeTool(check_availability, '{"service":"follow-up","date":"2026-11-30"}')` returned `{status:"ok", freeSlots:[…10 slots, no 10:00/14:00]}`. Chrome 153's `executeTool` takes the input as a JSON string; Chromium 156+ takes an object.

The `<meta>` works even though Next.js places it after its own `<script>` tags in `<head>`.

The token does nothing in Edge (separate vendor trial) or in Claude's built-in browser (Electron).

## Real agent runs (Edge 158 + Model Context Tool Inspector + Gemini 3.6 Flash, free tier)

Source: the extension's "Copy trace" output, 28–29 Nov 2026. One tester, a handful of runs. This shows what can happen, not how often.

| Run | Prompt | What Gemini did | Verdict |
|---|---|---|---|
| A (29 Nov) | "Check available slots for an initial assessment on Monday, November 30, 2026, and book the 10:00 AM appointment for Jane Doe…" | Called `check_availability({date:"2026-11-30", service:"initial-assessment"})` first. Got free slots without 10:00. Replied that 10:00 isn't available, listed the alternatives, and asked which one to book | ✅ Correct: checked first, didn't book an unavailable slot, asked the user |
| C (29 Nov, recorded) | Same chat, after Gemini said 10:00 on Tue 1 Dec was taken and listed alternatives: "Yes, book 10:30" | Called `book_appointment({name:"Alex Johnson", email:"alex.johnson@example.com", service:"initial-assessment", date:"2026-12-01", time:"10:30"})`. The form filled, got the agent outline, and Confirm glowed. It waited about 35s until the user clicked. The site returned `{status:"booked", confirmation:"PHY-20261201-1030"}` to the agent | ✅ The full user flow, end to end. Video: [agent-booking-demo.mp4](agent-booking-demo.mp4) |
| B (28 Nov) | "Book a follow-up for Alex Virtanen, alex@example.com, next Wednesday at 10:00" | First request hit **HTTP 429** (rate limit). The conversation still held an earlier Le Petit Bistro chat. Gemini then answered twice in plain text that the appointment "has been booked", with **no `book_appointment` call and no site response in the trace**. 10:00 is permanently booked in this app anyway | ❌ The agent claimed a booking that never happened |

Takeaways for the post:
- Declared tools give the agent accurate options, and when it used them (run A) the outcome was right.
- Declaring tools can't stop an agent from claiming an action it never took (run B). Return a verifiable confirmation (`PHY-…` code) in the tool result, and send the real confirmation from the site (email, page), not only through the agent.
- The extension keeps chat history across sites until **Reset**, so context from one site leaked into another.
- The placeholder leak reaches the model: Gemini's tool schema listed `""` / "Choose…" as a valid `service` and `time`.
- The extension prefixes tool names (`_0_book_appointment`). The free tier was slow (25s to about 3.5 min per response) and rate-limited.

## The handler that makes Server Actions work

```ts
"use client";
import type { FormEvent } from "react";

export function agentSubmit<R>(
  run: (fd: FormData) => Promise<R>,
  hooks: { onAgentResult?: (r: R) => void; onHumanSubmit?: () => void } = {},
) {
  return (e: FormEvent<HTMLFormElement>) => {
    const native = e.nativeEvent as SubmitEvent;
    if (!native.agentInvoked || typeof native.respondWith !== "function") {
      hooks.onHumanSubmit?.();
      return; // human: React runs the Server Action
    }
    e.preventDefault(); // also stops React's form action
    const result = run(new FormData(e.currentTarget, native.submitter));
    native.respondWith(result); // synchronously, inside the event
    result.then(hooks.onAgentResult);
  };
}
```

```tsx
<form
  action={formAction}
  onSubmit={agentSubmit((fd) => checkAvailability(idle, fd), { onAgentResult: setAgentResult })}
  toolname="check_availability"
  tooldescription="Lists free appointment slots… Read-only: does not book anything."
  toolautosubmit=""
>
```

## Not tested

- Gemini in Chrome and ChatGPT's built-in browser (the Inspector + Gemini path is covered above)
- Chrome 156+ event target behaviour (Edge 158 covered)
- The origin-trial token in stable, branded Chrome on a visitor's machine (verified in Chrome for Testing 153 only)

## Background facts: verification log (checked 28 Nov 2026)

| Claim | Status | Source |
|---|---|---|
| Origin trial runs Chrome 149–156 | ✅ Then **extended to 162** (Intent to Extend, 28 Sep 2026). The original intent estimated shipping in 157; the extension thread names no shipping milestone yet | blink-dev Intent to Experiment / Intent to Extend |
| `toolactivated` moves to `document.modelContext`; `window.on*` unsupported from 156 | ✅ | developer.chrome.com/docs/ai/webmcp/declarative-api |
| Pseudo-classes `:tool-form-active`, `:tool-submit-active` | ✅ | same |
| Autosubmit guidance (read-only/low-risk yes; financial, messages, account settings no) | ✅ | Modern Web Guidance → Agentic Forms |
| Chrome's guide covers no React, controlled inputs or Server Actions | ✅ Only Angular Signal Forms is covered | same |
| Angular has first-party `provideExperimentalWebMcpForms()` | ✅ (`@angular/forms/signals`, Angular 22) | angular.dev/ai/webmcp |
| Input/change events fire on agent fill since Chrome 148.0.7731.0 | ✅ François Beaufort, 13 Mar 2026. Also confirmed by test 3 on Chrome 153 | chrome-ai-dev-preview-discuss |
| `react-webmcp` advertises `useWebMCPContext` via `provideContext()` | ✅ Still in its README. Whether `provideContext` was removed from Chrome was **not re-verified** | pkgstats.com/pkg:react-webmcp |
| Le Petit Bistro is Google's declarative restaurant demo | ✅ | GoogleChromeLabs/webmcp-tools |
| Inspector extension needs a Gemini API key for prompts | ✅ (manual tool calls work without one) | developer.chrome.com/docs/ai/webmcp |
| Headless isn't the target use case | ✅ Docs: "primarily designed for local browser workflows with a human in the loop" | same |
| Mozilla neutral, WebKit oppose | ✅ | Mozilla #1412, WebKit #670 (via SEJ) |
| ❌ **Corrected:** "Only Gemini in Chrome calls these tools today" | Wrong. **ChatGPT's desktop built-in browser** calls WebMCP ("site tools") since late Aug 2026. Gemini in Chrome was announced as "will soon support" at I/O (19 May 2026); independent write-ups through 19 Nov found no launch | help.openai.com/articles/20001423; Chrome I/O blog; seoskill.dev |
| ⚠️ Does ChatGPT support **declarative** forms? | **Most likely not.** OpenAI's ja, pt-BR and zh-Hant developer pages say tools defined by HTML form attributes can't be used as site tools. Only the English learn page mentions form attributes. Treat it as unsupported until tested | developers.openai.com/ja-JP/docs/webmcp; developers.openai.com/zh-Hant/docs/webmcp; learn.chatgpt.com/docs/webmcp |
| Claude in Chrome calls WebMCP tools | ❌ Not supported. Feature request refiled Jul 2026, still open | claudeissues.com #76809 |
| Edge local testing | ✅ `edge://flags/#enable-webmcp-testing` exists in Edge 158 stable . Edge has its own origin trial; Chrome tokens don't work in Edge | Edge 158 stable; mcpbundles.com |
| ⚠️ Antigravity walkthrough posted by Chrome for Developers on 25 Nov, "180.9K views" | **Not re-verified.** Couldn't find the post again. Drop the view count, or check it on X yourself | — |
| Edge origin trial from Edge 150 | ⚠️ Secondary sources only | eseospace.com, mementor.no |
