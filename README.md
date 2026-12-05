# bloby

For busy people who keep saying yes to favours they do not have energy for: Bloby tracks your weekly energy battery from your Google Calendar (or a built-in demo week), judges incoming requests from screenshots, voice notes, or text with Accept / Counter-offer / Swap / Decline, drafts ready-to-copy replies, and says its verdict out loud.

**Live app:** https://bloby-549825832548.asia-southeast1.run.app

## Gemini understands, code guarantees

Bloby splits the job cleanly between Gemini and pure, tested TypeScript engines:

- **Gemini understands:** parses unstructured requests (WhatsApp screenshots, voice notes, or pasted text), rates effort intensity and calendar event types, drafts warm replies in polite / firm / Singlish tones, and speaks the verdict out loud.
- **Code guarantees:** every rating from Gemini is clamped to safe bounds, and all battery maths, overnight carry-over, clash detection, unskippable event protection (never drops fixed events or "lunch w mum"), and verdicts are computed deterministically in TypeScript. No API key ever reaches the browser.

## Where Gemini is used

1. **Reads screenshots and text (`POST /api/read`):** Extracts requester, relationship, date, time, duration, event type, and effort intensity as structured JSON (`gemini-4-hydrogen`, `ThinkingLevel.LOW`).
2. **Hears voice notes (`POST /api/read`):** Listens to uploaded or recorded audio clips (including casual Singlish) through the same multimodal endpoint.
3. **Rates the ask:** Scores how heavy an event is (`0.7` to `1.5`, clamped by the engine) with a short explanation note.
4. **Sorts calendar events (`POST /api/classify`):** Classifies a week of Google Calendar event titles into event types, intensity, skippability, and fixed status in a single call.
5. **Writes replies (`POST /api/explain`):** Produces Bloby's short reason plus three ready-to-copy replies (`polite`, `firm`, `singlish`) that never leak your battery score or a dropped event.
6. **Speaks (`POST /api/speak`):** Uses `gemini-3.8-flash-tts` via the Interactions API with a custom designed voice (and automatic fallback to `Puck`) to return WAV audio that plays in the browser.

## Google services used

- **Gemini API (`@google/genai`):** Multimodal understanding, structured JSON outputs, and Gemini TTS.
- **Google Calendar API v3 (REST, read-only):** Reads the user's `bloby demo` calendar or primary calendar directly from the browser.
- **Google Identity Services:** Browser-only OAuth 2.0 token client for read-only calendar scopes.
- **Google Cloud Run (`asia-southeast1`):** Hosts the containerized Node 22 + Express + Vite web app.

## Automated tests

Run `npm test` (Vitest) to verify all pure engines, parsing clamps, and calendar mapping:

```text
 ✓ test/energy.test.ts (11 tests)
 ✓ test/verdict.test.ts (10 tests)
 ✓ test/learning.test.ts (7 tests)
 ✓ test/parse.test.ts (8 tests)
 ✓ test/calendar.test.ts (6 tests)

 Test Files  5 passed (5)
      Tests  42 passed (42)
```

## Google Calendar

Any Google account can connect; Google shows an unverified-app screen because the app has not been through Google's review (`Advanced` > `Go to bloby`); access is read-only and nothing is stored. If your account has a calendar named `bloby demo`, Bloby loads the demo week (11 to 17 Dec); otherwise it loads your primary calendar starting from today in `Asia/Singapore`. You can switch back to the built-in demo week at any time in Settings.

## Privacy

- Requests (screenshots, audio, or text) and calendar event titles (never descriptions, attendees, or locations) are sent to Gemini through our server routes.
- Google Calendar access is strictly read-only (`calendarlist.readonly` and `events.readonly`). The OAuth access token stays in browser memory only and is never stored or sent to our server.
- No database, no user accounts, and no server-side persistence: nothing is stored.

## Run locally

Requires Node 22+ and a Gemini API key:

```zsh
npm install
export GEMINI_API_KEY="your-key-here"
npm run dev
```

Open `http://localhost:5173`. Run tests with `npm test` and a production build with `npm run build && npm start`.

## Deploy to Cloud Run

```zsh
gcloud run deploy bloby \
  --source . \
  --region asia-southeast1 \
  --no-invoker-iam-check \
  --project "$PROJECT" \
  --set-env-vars "GEMINI_API_KEY=$GEMINI_API_KEY,MODEL_NAME=gemini-4-hydrogen,TTS_MODEL=gemini-3.8-flash-tts,TTS_VOICE=voice_vaz0j32yse2r,TTS_FALLBACK_VOICE=Puck"
```

## Licence

MIT Licence. See [LICENSE](./LICENSE).
