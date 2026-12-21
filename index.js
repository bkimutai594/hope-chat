// index.js
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { commands } from "./commands.js";
import "./server.js";

async function loadPlugins() {
  const pluginsDir = path.resolve("plugins");
  if (!fs.existsSync(pluginsDir)) return;

  const files = fs
    .readdirSync(pluginsDir)
    .filter((f) => f.endsWith(".js"))
    .sort();

  for (const file of files) {
    const filePath = path.join(pluginsDir, file);
    await import(pathToFileURL(filePath).href);
  }
}

function checkEnv() {
  const recommended = [
    "BOT_API_KEY",
    "BOT_API_URL",
    "WHATSAPP_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "VERIFY_TOKEN",
  ];
  const missing = recommended.filter((key) => !process.env[key]);
  if (missing.length) {
    console.warn(`[HopeChat] Missing env vars: ${missing.join(", ")}`);
  }
}

checkEnv();
await loadPlugins();
console.log(`[HopeChat] Ready with ${commands.size} registered command entries.`);
