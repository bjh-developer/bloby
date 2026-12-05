# Bloby Technical Documentation

This document details the architecture, deterministic engines, Gemini API integration, browser-only Google Calendar OAuth pipeline, and mobile Safari audio engineering behind **Bloby**.

---

## 1. High-Level Architecture

Bloby is a single-repository **Node 22 + TypeScript** web application deployed as a single container on **Google Cloud Run (`asia-southeast1`)**. The container serves both the static **React + Vite** SPA (`dist/`) and an **Express** API proxy (`dist-server/server/index.js`). All Gemini API credentials remain strictly on the server; no API key ever reaches the browser.

```mermaid
flowchart LR
  subgraph Browser["Client (React + Vite SPA in Browser)"]
    UI["Single-Stage UI\nHome, Blob SVG, Bottom Sheets"]
    Store["In-Memory Store\nsrc/store.tsx (zero DB)"]
    Engines["Pure TS Engines\nenergy, verdict, learning, parse"]
    Audio["Audio Pipeline\nHTMLAudioElement + MediaRecorder"]
    Cal["Google Calendar Client\nGIS OAuth + Calendar API v3"]
    UI <--> Store
    UI <--> Engines
    UI <--> Audio
    UI <--> Cal
  end

  subgraph CloudRun["Cloud Run Container (Node 22 + Express)"]
    Express["Express Server\nRate Limit (60/10m) + Static dist/"]
    GeminiSvc["server/gemini.ts\nSchemas, Timeout, Retry, WAV Cache"]
    Express --> GeminiSvc
  end

  subgraph Google["Google Services"]
    GCal["Google Calendar REST API\n(read-only, Bearer token)"]
    GText["Gemini 4 Hydrogen\n(generateContent JSON)"]
    GTTS["Gemini 3.8 Flash TTS\n(Interactions REST WAV)"]
  end

  UI -- "POST /api/read, /explain, /classify, /speak" --> Express
  Cal -- "Direct browser fetch\n(token stays in RAM)" --> GCal
  GeminiSvc -- "@google/genai SDK" --> GText
  GeminiSvc -- "POST /v1beta/interactions" --> GTTS
```

### Core Principle: "Gemini understands, code guarantees"

| Layer | Responsibility | Guarantees |
|---|---|---|
| **Gemini (`server/gemini.ts`)** | Reads screenshots/text, hears voice notes, classifies calendar titles, drafts replies, synthesizes speech | Strict JSON `responseSchema`, `ThinkingLevel.LOW`, 20 s timeout, 1 retry after 2 s, untrusted-data prompt framing |
| **Pure TS Engines (`src/engine/*`)** | Clamps Gemini ratings, computes battery curves, checks clashes, decides Accept/Counter/Swap/Decline, updates learned multipliers | Deterministic, zero `Date` objects, sub-millisecond client execution, 42 Vitest unit tests |

---

## 2. End-to-End Request Flow

```mermaid
sequenceDiagram
  actor User
  participant UI as Home.tsx + audio.ts
  participant Engine as parse.ts + verdict.ts
  participant Server as Express + gemini.ts
  participant Gemini as Gemini API (Hydrogen + TTS)

  User->>UI: Type text, hold-to-record mic, or upload screenshots/audio
  Note over UI: Images downscaled to max 1536px JPEG 0.85 on canvas.<br/>Mic tracks stopped + HTMLAudioElement blessed on tap.
  UI->>Server: POST /api/read (images/audio/text + active today/weekday)
  Server->>Gemini: generateContent (READ_SCHEMA + ThinkingLevel.LOW)
  Gemini-->>Server: Structured JSON (ParsedRequest)
  Server-->>UI: ParsedRequest JSON

  UI->>Engine: toCalEvent(parsed)
  alt Missing dateISO or startTime
    UI-->>User: Opens ClarifySheet ("Which day ah?")
    User->>UI: Picks day + start time
  end

  UI->>Engine: decide(askEvent, dayStart, dayEvents, multipliers)
  Engine-->>UI: Verdict (instant, deterministic)
  Note over UI: Main Bloby morphs compact, shows badge + battery bar inline

  par Parallel async calls
    UI->>Server: POST /api/explain (verdict numbers + requester)
    Server->>Gemini: generateContent (REPLY_SCHEMA)
    Gemini-->>Server: ReplyPack (reason, polite, firm, singlish)
    Server-->>UI: ReplyPack -> fills speech bubble + reply tabs
  and
    UI->>Server: POST /api/speak (natural verdict script)
    Server->>Gemini: POST /v1beta/interactions (gemini-3.8-flash-tts)
    Gemini-->>Server: base64 audio/wav (24kHz mono 16-bit)
    Server-->>UI: raw audio/wav (32-entry RAM cache)
    UI-->>User: Auto-plays via loudspeaker + animates talking mouth
  end
```

---

## 3. Browser-Only Google Calendar Flow

Google Calendar tokens never touch the Bloby server and are never persisted to `localStorage` or cookies.

```mermaid
sequenceDiagram
  actor User
  participant Settings as Settings.tsx
  participant GCalClient as src/calendar/google.ts
  participant GIS as Google Identity Services
  participant GCalAPI as Google Calendar API v3
  participant Server as POST /api/classify

  User->>Settings: Tap "Connect Google Calendar"
  Settings->>GCalClient: connectGoogleCalendar() (sync from tap)
  GCalClient->>GIS: initTokenClient + requestAccessToken (readonly scopes)
  GIS-->>GCalClient: access_token (stored in JS module RAM only)
  GCalClient->>GCalAPI: GET /users/me/calendarList (Bearer token)
  GCalAPI-->>GCalClient: All non-deleted calendars (shown in Settings picker)
  GCalClient->>GCalAPI: GET /calendars/{id}/events (7-day window, Asia/Singapore)
  GCalAPI-->>GCalClient: Raw Google event items
  Note over GCalClient: mapGoogleEvents() filters all-day, cancelled,<br/>transparent, declined; clips past midnight to 1440
  GCalClient->>Server: POST /api/classify (id, title, date, start, end only)
  Server-->>GCalClient: EventClassification[] (type, intensity, skippability, isFixed)
  Note over GCalClient: applyClassification() clamps ratings;<br/>groupWeek() buckets into 7 day arrays
  GCalClient-->>Settings: LoadedCalendar -> updates StoreContext
```

- **Multi-calendar picker:** Once connected, Settings displays a `Reading from` selector listing every non-deleted calendar under the Google account. Switching calendars reuses the in-memory OAuth token via `switchGoogleCalendar(calendarId)`.
- **Demo vs Live clock:** Selecting `bloby demo` loads the fixed `2026-12-11` to `2026-12-17` window (matching the demo fixtures). Selecting any other calendar (such as a judge's `primary` calendar) automatically switches to today + 7 days live in `Asia/Singapore` using `Intl.DateTimeFormat`.

---

## 4. Pure TypeScript Engines

All time calculations operate on integer **minutes from local midnight** (`0..1440`) and `yyyy-mm-dd` date strings.

### 4.1 Energy Engine (`src/engine/energy.ts`, `src/engine/eventTypes.ts`)
- Day starts at `08:00` (`480` min), iterating over events sorted by `start`.
- **Gap recovery:** $+0.1 \times \min(\text{gap}, 30)$ before each event (capped at $+3$).
- **Event weight:**
  $$\text{amount} = \text{WEIGHT\_PER\_HOUR}[\text{type}] \times m[\text{type}] \times \text{clamp}(\text{intensity}, 0.7, 1.5) \times \frac{\text{end} - \text{start}}{60}$$
- **Back-to-back penalty:** For non-recovery events after the first event, if $\text{gap} < 10$ min, $\text{amount} \times= 1.25$.
- **Recovery vs Drain:** `exercise` (`6/hr`) and `rest` (`4/hr`) add to battery (capped at `100`); all other 10 types subtract (floored at `0`).
- **Overnight carry-over:** $\text{nextDayStart}(E) = \text{clamp}(E + 45, 30, 90)$.
- **Bands:** `>= 80` full, `>= 60` good, `>= 40` okay, `>= 20` low, `< 20` empty.

### 4.2 Verdict Engine (`src/engine/verdict.ts`)
Constants: `FLOOR_LEVEL = 25`, `COMFORTABLE = 40`, `MIN_SKIPPABILITY = 0.3`.
1. Find strict same-date overlaps (`a.start < b.end && b.start < a.end`). Any clash where `isFixed === true` immediately returns **Decline**.
2. Compute `baseEnd = endOfDay(dayEvents)` and `fullEnd = endOfDay(dayEvents + ask)`. If `clashes.length === 0 && fullEnd >= 40`, return **Accept**.
3. **Counter candidate:** Only if `minutes(ask) >= 60`. New duration = $\max(30, \lfloor (\text{mins} / 2) / 30 \rfloor \times 30)$. Valid iff clash-free and `endOfDay >= 25`.
4. **Swap candidate:** Pool is all non-fixed, non-recovery events when `clashes === 0`, the single clashing event when `clashes === 1`, or empty when `clashes >= 2`. Filtered to `clamp(skippability, 0, 1) >= 0.3`. Selects the single removal maximizing `endOfDay`, valid iff `>= 25`.
5. If both are valid, selects the higher projected battery (tie -> Counter) and records the other as `alternative`. If neither is valid, returns **Decline** (`nextDayStart = nextDayStart(baseEnd)`).

### 4.3 Online Learning Engine (`src/engine/learning.ts`, `src/engine/demoData.ts`)
- Given morning check-in error $e = \text{predictedStart} - \text{actualStart}$, each event type's contribution is computed as its share of yesterday's total drain (or total recovery):
  - Drain types: $m'[t] = \text{clamp}(m[t] \times (1 + 0.5 \cdot \frac{e}{100} \cdot \text{share}_t), 0.5, 2.0)$
  - Recovery types: $m'[t] = \text{clamp}(m[t] \times (1 - 0.5 \cdot \frac{e}{100} \cdot \text{share}_t), 0.5, 2.0)$
- `demoData.ts` replays a 21-day history (`replay`) producing `helpingFriend = 1.4238`. Picking face 1 (`low` = 40) in the morning check-in updates `helpingFriend` to `1.7798`.

---

## 5. Server API Contracts (`server/index.ts`, `server/gemini.ts`)

- **Body limit:** `15mb` JSON (supports up to 3 downscaled JPEG screenshots or voice notes).
- **Rate limit:** In-memory sliding window per IP (`60` requests per `10` minutes on `/api/*`; `/api/health` exempt; returns HTTP `429`).
- **Failure policy:** Every Gemini call uses a 20 s timeout (`25 s` for TTS), retries once after 2 s on timeout / 429 / 500, then returns HTTP `503 { "error": "napping" }`. Request bodies and keys are never logged.

| Endpoint | Request Body | Response | Gemini Call |
|---|---|---|---|
| `GET /api/health` | None | `{ "ok": true }` | None |
| `POST /api/read` | `{ images?, audio?, text?, today?, weekday? }` | `ParsedRequest` JSON | `gemini-4-hydrogen`, `READ_SCHEMA`, `ThinkingLevel.LOW` |
| `POST /api/explain` | `{ kind, baseEnd, fullEnd, projectedEnd, nextDayStart, requester, relationship, dropTitle?, counter? }` | `ReplyPack` JSON | `gemini-4-hydrogen`, `REPLY_SCHEMA`, `ThinkingLevel.LOW` |
| `POST /api/classify` | `{ events: RawCalEvent[], today?, weekday? }` (max 60) | `EventClassification[]` JSON | `gemini-4-hydrogen`, `CLASSIFY_SCHEMA`, `ThinkingLevel.LOW` |
| `POST /api/speak` | `{ text }` (max 400 chars) | Raw `audio/wav` | `POST /v1beta/interactions` (`gemini-3.8-flash-tts`, `voice_vaz0j32yse2r`, fallback `Puck`, 32-entry RAM cache) |

---

## 6. Mobile Safari Audio & Single-Stage UI

### iOS Safari Loudspeaker Routing (`src/audio.ts`)
On iOS WebKit, creating or resuming a Web Audio `AudioContext` in a tab that has ever called `navigator.mediaDevices.getUserMedia({ audio: true })` binds audio output to WebKit's `VoiceProcessingIO` unit (earpiece / "call mode"). Bloby solves this cleanly:
1. **Zero `AudioContext`:** All TTS playback uses a singleton `HTMLAudioElement` (`sharedAudioEl`).
2. **Gesture blessing:** Synchronously inside `click` / `touchend` events (and inside `check` after mic teardown), `primeAudioForAsyncPlay()` / `reprimeAudioForLoudspeaker()` plays a tiny silent WAV on the `<audio>` element, clearing Safari's async playback restriction so TTS auto-plays 4 to 8 seconds later when `/api/speak` returns.
3. **AudioSession reset:** Before recording, `navigator.audioSession.type` is set to `"auto"`. When recording stops, all `MediaStreamTrack`s are disabled, stopped, and removed from the stream, and `navigator.audioSession.type` is toggled `"auto"` -> `"playback"` to force iOS back to the bottom loudspeaker.

### Single-Stage Living Mascot (`src/ui/Home.tsx`, `src/ui/Blob.tsx`)
- **SVG squash physics:** Bottom-anchored ellipse with $\text{scaleY} = 0.45 + 0.55 \cdot (E/100)^{0.8}$ and $\text{scaleX} = \min(1.55, 1/\text{scaleY})$.
- **Modes on one stage:** `idle` (100dvh, non-scrolling, mood glow, pokeable Bloby, battery bar, `Ask Bloby`) -> `compose` (morphing bottom dock with text input, `Hold to record`, and `+` upload sheet) -> `thinking` / `napping` -> inline `verdict` (Bloby morphs compact, speech bubble with 44x44 pulsing speaker, short `Yes` / `No` / `Swap` / `Counter` badge, remaining energy bar, collapsible `See the maths`, and 3-tone reply card).

---

## 7. Repository Map & Automated Tests

```text
server/
  index.ts            Express server, rate limit, static dist/ serving, /api routes
  gemini.ts           @google/genai calls, JSON schemas, retry logic, TTS REST + WAV cache
  prompts.ts          READ_REQUEST, REPLY, CLASSIFY prompt templates
src/
  types.ts            Shared TypeScript interfaces
  store.tsx           In-memory React Context (demo week, calendar week, multipliers, check-in)
  api.ts              Typed fetch wrappers for /api/*
  audio.ts            Loudspeaker-safe HTMLAudioElement playback & iOS AudioSession manager
  engine/             Pure deterministic engines (eventTypes, energy, verdict, learning, demoData, parse)
  calendar/           Google Identity Services OAuth client (google.ts) + timezone mapper (map.ts)
  ui/                 Blob.tsx, Home.tsx, WeekSheet.tsx, Settings.tsx, AttachSheet.tsx, ClarifySheet.tsx
test/
  energy.test.ts      11 tests (drain, recovery, back-to-back, clamping, carry-over, levelAt)
  verdict.test.ts     10 tests (Jun swap, cousin accept, boss decline, fixed clash, unskippable lunch, counter)
  learning.test.ts     7 tests (share-weighted updates, clamping, 21-day replay, check-in)
  parse.test.ts        8 tests (JSON validation, tone defaults, unknown types, intensity clamp, applyClassification)
  calendar.test.ts     6 tests (Asia/Singapore mapping, UTC conversion, filtering, midnight clipping, weekDatesFrom)
```

All **5 test files (42 tests)** run via `npm test` (Vitest) in ~500 ms.
