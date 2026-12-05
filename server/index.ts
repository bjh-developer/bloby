import express, { type NextFunction, type Request, type Response } from "express";
import path from "node:path";
import { classifyEvents, explainVerdict, readRequest, speakText } from "./gemini.js";

const distDir = path.resolve(process.cwd(), "dist");

const app = express();
app.set("trust proxy", true);
const port = Number(process.env.PORT) || 8080;

app.use(express.json({ limit: "15mb" }));

// Health check (exempt from rate limit)
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// Per-IP rate limit on /api/*: 60 requests per 10 minutes
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 60;
const rateHits = new Map<string, number[]>();

function apiRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (rateHits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    res.status(429).json({ error: "too many requests" });
    return;
  }
  recent.push(now);
  rateHits.set(ip, recent);
  next();
}

app.use("/api", apiRateLimit);

app.post("/api/read", async (req, res) => {
  try {
    const body = req.body ?? {};
    const hasImages = Array.isArray(body.images) && body.images.length > 0;
    const hasAudio = Boolean(body.audio && body.audio.data);
    const hasText = typeof body.text === "string" && body.text.trim().length > 0;
    if (!hasImages && !hasAudio && !hasText) {
      res.status(400).json({ error: "provide images, audio, or text" });
      return;
    }
    const parsed = await readRequest({
      images: body.images,
      audio: body.audio,
      text: body.text,
      today: typeof body.today === "string" ? body.today : undefined,
      weekday: typeof body.weekday === "string" ? body.weekday : undefined,
    });
    res.json(parsed);
  } catch {
    res.status(503).json({ error: "napping" });
  }
});

app.post("/api/explain", async (req, res) => {
  try {
    const body = req.body ?? {};
    if (typeof body.kind !== "string") {
      res.status(400).json({ error: "missing kind" });
      return;
    }
    const pack = await explainVerdict({
      kind: body.kind,
      baseEnd: Number(body.baseEnd) || 0,
      fullEnd: Number(body.fullEnd) || 0,
      projectedEnd: Number(body.projectedEnd) || 0,
      nextDayStart: Number(body.nextDayStart) || 0,
      requester: typeof body.requester === "string" ? body.requester : "them",
      relationship: typeof body.relationship === "string" ? body.relationship : "friend",
      dropTitle: typeof body.dropTitle === "string" ? body.dropTitle : undefined,
      counter: typeof body.counter === "string" ? body.counter : undefined,
    });
    res.json(pack);
  } catch {
    res.status(503).json({ error: "napping" });
  }
});

app.post("/api/classify", async (req, res) => {
  try {
    const body = req.body ?? {};
    if (!Array.isArray(body.events)) {
      res.status(400).json({ error: "missing events array" });
      return;
    }
    const ratings = await classifyEvents(body.events, {
      today: typeof body.today === "string" ? body.today : undefined,
      weekday: typeof body.weekday === "string" ? body.weekday : undefined,
    });
    res.json(ratings);
  } catch {
    res.status(503).json({ error: "napping" });
  }
});

app.post("/api/speak", async (req, res) => {
  try {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text) {
      res.status(400).json({ error: "missing text" });
      return;
    }
    const wav = await speakText(text);
    res.setHeader("Content-Type", "audio/wav");
    res.send(wav);
  } catch {
    res.status(503).json({ error: "napping" });
  }
});

app.use(express.static(distDir));

app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api")) {
    next();
    return;
  }
  res.sendFile(path.join(distDir, "index.html"));
});

app.listen(port, () => {
  console.log(`bloby server listening on port ${port}`);
});
