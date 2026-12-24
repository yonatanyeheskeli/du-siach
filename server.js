// דו-שיח: שרת קטן שמגיש את האפליקציה ומנסח מחדש הודעות בעזרת Claude.
// הפעלה: npm install && npm start  →  http://localhost:3000
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(here, "public");
const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.DUSIACH_MODEL || "claude-opus-5-5";

// בלי מפתח (ANTHROPIC_API_KEY) או פרופיל `ant auth login`, הקריאה הראשונה תיכשל
// והשרת יעבור למצב ניסוח מקומי.
let client = null;
const key = process.env.ANTHROPIC_API_KEY || "";
if (key.startsWith("sk-ant-") || process.env.ANTHROPIC_AUTH_TOKEN) {
  try {
    client = new Anthropic();
  } catch {
    client = null;
  }
}

const SYSTEM_PROMPT = `אתה "דו-שיח", עוזר שעוזר להורים גרושים או פרודים לתקשר זה עם זה על הילדים בצורה רגועה ועניינית.
המשתמש כותב טיוטת הודעה להורה השני. תפקידך להציע ניסוח מחדש בעברית טבעית וישראלית (לא תרגומית) ש:
- שומר על אותה כוונה ואותה בקשה מעשית. לא מוותר בשם המשתמש על מה שהוא רוצה ולא מוסיף התחייבויות חדשות.
- מוריד האשמות, הכללות ("תמיד", "אף פעם"), סרקזם, עלבונות ואיומים.
- מתמקד בעובדות, בילדים ובבקשה ברורה וקונקרטית (שעה, תאריך, סכום) כשיש כזו.
- קצר, ענייני ואנושי. לא מתנצל יותר מדי ולא נשמע כמו רובוט או מטפל.
- כתוב בגוף ראשון, כמו שהמשתמש היה כותב בוואטסאפ.
אם הטיוטה כבר רגועה ועניינית, החזר אותה כמעט כמו שהיא וציין זאת.
אל תוסיף פרטים שלא הופיעו בטיוטה או בהקשר.
החזר גם עד שלוש תגיות קצרות (2-3 מילים כל אחת) שמתארות מה שינית, למשל "בלי האשמות", "בקשה מפורשת", "אותה כוונה",
ורמת טעינות של הטיוטה המקורית: calm, tense או hostile.`;

const SCHEMA = {
  type: "object",
  properties: {
    rephrased: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    tone: { type: "string", enum: ["calm", "tense", "hostile"] },
  },
  required: ["rephrased", "tags", "tone"],
  additionalProperties: false,
};

async function rephrase({ draft, context, childName, otherName }) {
  const recent = Array.isArray(context)
    ? context
        .slice(-8)
        .map((m) => `${m.from}: ${m.text}`)
        .join("\n")
    : "";
  const userContent = [
    childName ? `שם הילד/ה: ${childName}` : "",
    otherName ? `ההודעה נשלחת אל: ${otherName}` : "",
    recent ? `ההודעות האחרונות בשיחה (להקשר בלבד):\n${recent}` : "",
    `הטיוטה לניסוח מחדש:\n${draft}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: SCHEMA },
    },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userContent }],
  });

  if (response.stop_reason === "refusal") {
    const err = new Error("refusal");
    err.code = "refusal";
    throw err;
  }
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  const parsed = JSON.parse(text);
  return { ...parsed, source: "ai" };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readBody(req, limit = 100_000) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/status") {
    return sendJson(res, 200, { ai: Boolean(client), model: MODEL });
  }

  if (url.pathname === "/api/rephrase" && req.method === "POST") {
    if (!client) return sendJson(res, 503, { error: "no_credentials" });
    try {
      const body = await readBody(req);
      const draft = String(body.draft || "").trim();
      if (!draft) return sendJson(res, 400, { error: "empty_draft" });
      if (draft.length > 4000) return sendJson(res, 400, { error: "too_long" });
      const result = await rephrase({
        draft,
        context: body.context,
        childName: body.childName,
        otherName: body.otherName,
      });
      return sendJson(res, 200, result);
    } catch (error) {
      if (error.code === "refusal") return sendJson(res, 422, { error: "refusal" });
      if (error instanceof Anthropic.AuthenticationError) {
        console.error("מפתח API לא תקין");
        client = null;
        return sendJson(res, 503, { error: "no_credentials" });
      }
      if (error instanceof Anthropic.RateLimitError) {
        return sendJson(res, 429, { error: "rate_limited" });
      }
      if (error instanceof Anthropic.APIError) {
        console.error(`API error ${error.status}:`, error.message);
        return sendJson(res, 502, { error: "api_error" });
      }
      if (!(error instanceof SyntaxError)) {
        // בדרך כלל: לא הוגדרו פרטי גישה ל-Claude. עוברים למצב ניסוח מקומי.
        console.error("לא ניתן להתחבר ל-Claude:", error.message);
        client = null;
        return sendJson(res, 503, { error: "no_credentials" });
      }
      console.error(error);
      return sendJson(res, 500, { error: "server_error" });
    }
  }

  // קבצים סטטיים
  let filePath = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(url.pathname)));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end();
  }
  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) filePath = path.join(filePath, "index.html");
    const data = await fs.readFile(filePath);
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("לא נמצא");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`דו-שיח פועל: http://localhost:${PORT}`);
  console.log(client ? `ניסוח מחדש עם ${MODEL}` : "אין פרטי גישה ל-Claude: מצב ניסוח מקומי בלבד");
});
