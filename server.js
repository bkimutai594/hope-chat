// server.js
import express from "express";
import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleCommand } from "./commands.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

const BOT_NAME = process.env.BOT_NAME || "HopeChat";
const PORT = process.env.PORT || 3000;

// In-memory pairing state (use Redis/DB in production)
const pairingSessions = new Map();

// Resolve index.html from project root or ./public
const rootIndexPath = path.join(__dirname, "index.html");
const publicIndexPath = path.join(__dirname, "public", "index.html");
const indexPath = fs.existsSync(rootIndexPath) ? rootIndexPath : publicIndexPath;

// Serve static assets
app.use(express.static(__dirname));
if (fs.existsSync(path.join(__dirname, "public"))) {
  app.use(express.static(path.join(__dirname, "public")));
}

// 1. Pairing page route (fixes "Cannot GET /" and "Not Found")
app.get("/", (req, res) => {
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res
    .status(404)
    .send(
      `<h1>${BOT_NAME} is running</h1><p>Could not find <code>index.html</code> in <code>${__dirname}</code> or <code>public/</code>.</p>`
    );
});

// 2. Health check route
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    bot: BOT_NAME,
    indexFound: fs.existsSync(indexPath),
    uptime: Math.floor(process.uptime()),
  });
});

// Live connection status for the pairing page
app.get("/api/status", (req, res) => {
  const cloudApiConfigured = Boolean(
    process.env.WHATSAPP_TOKEN &&
      process.env.WHATSAPP_PHONE_NUMBER_ID &&
      process.env.VERIFY_TOKEN
  );
  const aiConfigured = Boolean(process.env.BOT_API_URL && process.env.BOT_API_KEY);

  res.json({
    bot: BOT_NAME,
    mode: "cloud_api",
    pairingCodeSupportedByOfficialApi: false,
    cloudApiConfigured,
    aiConfigured,
    uptime: Math.floor(process.uptime()),
  });
});

// This temporary UI code does not link a number to the official Cloud API.
app.post("/api/pair/request", (req, res) => {
  const phone = String(req.body?.phone || "").replace(/\D/g, "");
  if (phone.length < 7) {
    return res.status(400).json({ error: "Enter a valid phone number with country code." });
  }

  const code = crypto.randomBytes(4).toString("hex").toUpperCase();
  const expiresAt = Date.now() + 5 * 60 * 1000;
  pairingSessions.set(phone, { code, expiresAt, verified: false });

  return res.json({
    phone,
    code,
    expiresAt,
    note: "Official WhatsApp Cloud API uses Meta webhook credentials; pairing codes only apply if you attach a WhatsApp Web client.",
  });
});

// Verify the temporary code entered from the UI; this is not WhatsApp verification.
app.post("/api/pair/verify", (req, res) => {
  const phone = String(req.body?.phone || "").replace(/\D/g, "");
  const code = String(req.body?.code || "").trim().toUpperCase();
  const session = pairingSessions.get(phone);

  if (!session || Date.now() > session.expiresAt) {
    pairingSessions.delete(phone);
    return res.status(400).json({ error: "Pairing code expired or not found." });
  }
  if (session.code !== code) {
    return res.status(400).json({ error: "Invalid pairing code." });
  }

  session.verified = true;
  return res.json({
    paired: true,
    phone,
    transport: "cloud_api_status_only",
  });
});

// 3. Meta WhatsApp webhook verification (GET challenge)
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.VERIFY_TOKEN) {
    console.log(`[${BOT_NAME}] Webhook verified.`);
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// 4. Incoming WhatsApp messages
app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // Acknowledge quickly so Meta doesn't retry

  try {
    const msg = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!msg || msg.type !== "text") return;

    const from = msg.from;
    const userText = msg.text.body.trim();

    // Run "." prefix command first; otherwise fall back to AI reply
    const commandReply = await handleCommand(userText, { from, msg });
    const reply = commandReply ?? (await generateHopeChatReply(userText));

    if (reply) {
      await sendWhatsAppText(from, reply);
    }
  } catch (err) {
    console.error(`[${BOT_NAME}] Webhook error:`, err.message);
  }
});

// 5. Optional AI provider call
async function generateHopeChatReply(prompt) {
  if (!process.env.BOT_API_URL || !process.env.BOT_API_KEY) {
    return `${BOT_NAME}: Send .menu to see available commands. (Set BOT_API_URL and BOT_API_KEY in .env to enable AI replies.)`;
  }

  const resp = await fetch(process.env.BOT_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.BOT_API_KEY}`,
    },
    body: JSON.stringify({
      messages: [
        {
          role: "system",
          content: `You are ${BOT_NAME}, a helpful, concise, empathetic WhatsApp assistant.`,
        },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`Provider API failed: ${resp.status}`);
  }

  const data = await resp.json();
  return (
    data?.choices?.[0]?.message?.content ||
    data?.reply ||
    `${BOT_NAME} received your message.`
  );
}

// 6. Send text message via Meta WhatsApp Cloud API
async function sendWhatsAppText(to, body) {
  if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) {
    console.warn(
      `[${BOT_NAME}] Skipping send — missing WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID.`
    );
    return;
  }

  const url = `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`WhatsApp send failed (${resp.status}): ${errText}`);
  }
}

// 7. Start server helper (safe to import from index.js or run directly)
export function startServer() {
  return app.listen(PORT, () => {
    console.log(`[${BOT_NAME}] Running at http://localhost:${PORT}`);
    console.log(
      `[${BOT_NAME}] index.html: ${indexPath} (exists: ${fs.existsSync(indexPath)})`
    );
  });
}

// Auto-start if run directly with `node server.js`
if (process.argv[1] === __filename) {
  startServer();
}

export default app;
