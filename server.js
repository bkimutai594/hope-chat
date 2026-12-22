import express from "express";
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleCommand } from "./commands.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

// Serve static files (CSS, JS, images, index.html) from the project folder
app.use(express.static(__dirname));

// Explicitly serve the HopeChat pairing page at /
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

const BOT_NAME = process.env.BOT_NAME || "HopeChat";

// 1. Webhook verification (Meta GET challenge)
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// 2. Incoming WhatsApp messages
app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // Acknowledge quickly so Meta doesn't retry

  try {
    const msg =
      req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!msg || msg.type !== "text") return;

    const from = msg.from;
    const userText = msg.text.body;

    const commandReply = await handleCommand(userText);
    const reply = commandReply ?? await generateHopeChatReply(userText);
    await sendWhatsAppText(from, reply);
  } catch (err) {
    console.error("HopeChat error:", err);
  }
});

async function generateHopeChatReply(prompt) {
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

async function sendWhatsAppText(to, body) {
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
    throw new Error(`WhatsApp send failed: ${resp.status}`);
  }
}

app.listen(process.env.PORT || 3000, () => {
  console.log(`${BOT_NAME} listening on port ${process.env.PORT || 3000}`);
});
