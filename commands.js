import { randomInt } from "node:crypto";

const BOT_NAME = process.env.BOT_NAME || "HopeChat";
const START_TIME = Date.now();

// Command registry: add as many modules/commands as you want
export const commands = new Map();

function register(name, description, handler, aliases = []) {
  commands.set(name, { name, description, handler });
  for (const alias of aliases) {
    commands.set(alias, { name, description, handler });
  }
}

// --- CORE & BOT INFO ---
register("menu", "Show all available commands", () => {
  const unique = [...new Map([...commands.values()].map((c) => [c.name, c])).values()];
  const list = unique.map((c) => `.${c.name} — ${c.description}`).join("\n");
  return `*${BOT_NAME} Command Menu* (${unique.length} core commands)\n\n${list}\n\nTip: Any message without \".\" goes to AI chat.`;
}, ["help", "commands"]);

register("ping", "Check bot response speed", () => {
  return `Pong! ${BOT_NAME} is online.`;
});

register("uptime", "Show how long the bot has been running", () => {
  const secs = Math.floor((Date.now() - START_TIME) / 1000);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return `Uptime: ${h}h ${m}m ${s}s`;
});

register("owner", "Show bot info", () => {
  return `*${BOT_NAME}* v1.0\nBuilt on WhatsApp Cloud API + Node.js.`;
});

// --- MATH & CONVERTERS ---
register("calc", "Evaluate a math expression (e.g. .calc 12*8+4)", (args) => {
  const expr = args.join(" ").replace(/[^0-9+\\-*/().%\\s]/g, "");
  if (!expr) return "Usage: .calc 12 * 8 + 4";
  try {
    const result = Function(`\"use strict\"; return (${expr})`)();
    return `Result: ${result}`;
  } catch {
    return "Invalid math expression.";
  }
}, ["math"]);

register("temp", "Convert temperature (e.g. .temp 100 c to f)", (args) => {
  const val = parseFloat(args[0]);
  const unit = (args[1] || "").toLowerCase();
  if (Number.isNaN(val) || !["c", "f"].includes(unit)) {
    return "Usage: .temp <number> <c|f>  (e.g. .temp 37 c)";
  }
  return unit === "c"
    ? `${val}°C = ${((val * 9) / 5 + 32).toFixed(2)}°F`
    : `${val}°F = ${(((val - 32) * 5) / 9).toFixed(2)}°C`;
});

register("km2mi", "Convert km to miles", (args) => {
  const km = parseFloat(args[0]);
  if (Number.isNaN(km)) return "Usage: .km2mi <km>";
  return `${km} km = ${(km * 0.621371).toFixed(2)} miles`;
});

register("mi2km", "Convert miles to km", (args) => {
  const mi = parseFloat(args[0]);
  if (Number.isNaN(mi)) return "Usage: .mi2km <miles>";
  return `${mi} miles = ${(mi * 1.60934).toFixed(2)} km`;
});

// --- TEXT UTILITIES ---
register("upper", "Convert text to UPPERCASE", (args) => args.join(" ").toUpperCase() || "Usage: .upper <text>");
register("lower", "Convert text to lowercase", (args) => args.join(" ").toLowerCase() || "Usage: .lower <text>");
register("reverse", "Reverse text", (args) => args.join(" ").split("").reverse().join("") || "Usage: .reverse <text>");
register("count", "Count words and characters", (args) => {
  const text = args.join(" ").trim();
  if (!text) return "Usage: .count <text>";
  return `Words: ${text.split(/\\s+/).length}\nCharacters: ${text.length}`;
});
register("b64encode", "Encode text to Base64", (args) => {
  const text = args.join(" ");
  return text ? Buffer.from(text).toString("base64") : "Usage: .b64encode <text>";
});
register("b64decode", "Decode Base64 to text", (args) => {
  const text = args.join(" ");
  return text ? Buffer.from(text, "base64").toString("utf8") : "Usage: .b64decode <base64>";
});

// --- TIME & DATE ---
register("time", "Get current server time", () => new Date().toLocaleTimeString());
register("date", "Get current date", () => new Date().toDateString());
register("timestamp", "Get Unix timestamp", () => String(Math.floor(Date.now() / 1000)));

// --- FUN & RANDOM ---
register("dice", "Roll a 6-sided die", () => `🎲 You rolled a ${Math.floor(Math.random() * 6) + 1}`);
register("flip", "Flip a coin", () => (Math.random() < 0.5 ? "Heads" : "Tails"));
register("random", "Random number (e.g. .random 1 100)", (args) => {
  const min = parseInt(args[0] ?? "1", 10);
  const max = parseInt(args[1] ?? "100", 10);
  if (Number.isNaN(min) || Number.isNaN(max) || min > max) {
    return "Usage: .random <min> <max>";
  }
  return `Random: ${Math.floor(Math.random() * (max - min + 1)) + min}`;
});
register("password", "Generate a secure random password (e.g. .password 16)", (args) => {
  const len = Math.min(Math.max(parseInt(args[0] ?? "12", 10) || 12, 6), 64);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
  let pass = "";
  for (let i = 0; i < len; i++) {
    pass += chars[randomInt(chars.length)];
  }
  return pass;
}, ["pass"]);

// --- PUBLIC API COMMANDS (NO KEY REQUIRED) ---
register("joke", "Get a random joke", async () => {
  const r = await fetch("https://official-joke-api.appspot.com/random_joke");
  const d = await r.json();
  return `${d.setup}\n\n${d.punchline}`;
});

register("define", "Dictionary definition (e.g. .define hope)", async (args) => {
  const word = args[0];
  if (!word) return "Usage: .define <word>";
  const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
  if (!r.ok) return `No definition found for \"${word}\".`;
  const data = await r.json();
  const def = data?.[0]?.meanings?.[0]?.definitions?.[0]?.definition;
  return def ? `*${word}*: ${def}` : `No definition found for \"${word}\".`;
});

// --- ROUTER ---
export async function handleCommand(text, context) {
  if (!text.startsWith(".")) return null;
  const parts = text.slice(1).trim().split(/\\s+/);
  const cmdName = (parts.shift() || "").toLowerCase();
  const cmd = commands.get(cmdName);
  if (!cmd) return `Unknown command \".${cmdName}\". Send .menu to see commands.`;
  return await cmd.handler(parts, context);
}
