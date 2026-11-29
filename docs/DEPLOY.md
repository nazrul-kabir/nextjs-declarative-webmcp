# Deploying the demo to Vercel and testing with real agents

## What changed for a public deployment

- **Test hooks are off on Vercel.** `/api/stats` returns 404 and `/lab` shows nothing. Locally they still work. Set `DEMO_TEST_HOOKS=1` (Preview only) to turn them back on for automated checks.
  Without this, `/api/stats` would show every name and email visitors type in.
- **Demo notice** on the page: bookings are fake, don't enter real details.
- **Origin-trial tokens**: put them in `WEBMCP_ORIGIN_TRIAL_TOKENS` (comma-separated). They're sent as an `Origin-Trial` response header and as `<meta http-equiv="origin-trial">`, both read at build time, so redeploy after changing.

## 1. Deploy (from the repo root)

```powershell
npx vercel          # first time: log in in the browser, accept the defaults → Preview URL
npx vercel --prod   # production URL, e.g. https://webmcp-booking-demo.vercel.app
```

Alternative: fork this repo and import it at vercel.com/new.

Note: bookings live in server memory. On Vercel, each server instance has its own copy, and it resets on cold starts. The always-booked 10:00 and 14:00 slots behave the same everywhere, which is what the demo relies on.

## 2. Origin-trial tokens (so visitors don't need a flag)

| Browser | Where | Status (29 Nov 2026) |
|---|---|---|
| Chrome | developer.chrome.com/origintrials → **WebMCP** → register `https://<your-app>.vercel.app` | Trial extended to Chrome 162 |
| Edge | developer.microsoft.com/microsoft-edge/origin-trials → **WebMCP** | Microsoft's page lists an expiry of **17 Nov 2026**. Check before relying on it. If it's expired, Edge visitors need `edge://flags/#enable-webmcp-testing` |

Then in Vercel: Project → Settings → Environment Variables → `WEBMCP_ORIGIN_TRIAL_TOKENS` = `<chrome-token>[,<edge-token>]` → redeploy.

## 3. Real-agent test plan

| Agent | Works with declarative forms? | How to test |
|---|---|---|
| Model Context Tool Inspector + Gemini (Edge with flag) | ✅ already shown on localhost | Open the public URL, same prompts as before |
| Inspector + Gemini in **Chrome with the trial token, no flag** | ✅ Token verified in Chrome 153 with no flag (tools listed, `check_availability` returned JSON) | Tests the origin-trial path. Needs Chrome |
| Claude desktop built-in browser | ❌ No native WebMCP, even with the token (Electron, Chromium 156). Google's demos only "work" there because they load a JS polyfill | — |
| **ChatGPT desktop app**, built-in browser ("Site tools") | ❓ OpenAI's docs mostly say declarative tools are **not** supported | Open the URL in ChatGPT's built-in browser and check the **Site tools** menu. If `book_appointment` is missing, ChatGPT will fill the form by clicking and typing instead. Needs GPT-5.6 Sol/Terra (not Enterprise/Edu) |
| Gemini in Chrome | ❌ announced, not live (as of mid-Nov 2026) | — |
| Claude in Chrome | ❌ no WebMCP support (open feature request) | — |
| Copilot in Edge ("Browse with Copilot") | ❓ no evidence it uses WebMCP; documented as clicking and typing | Optional: try it and see whether it fills the form or reports tools |

## 4. Automated checks against a deployment (optional)

Set `DEMO_TEST_HOOKS=1` on the **Preview** environment, redeploy, then:

```powershell
$env:BASE_URL="https://<preview-url>.vercel.app"; npm run check
```

Run counts from `/api/stats` can be off on Vercel because requests may land on different server instances. Treat local runs as the reference.
