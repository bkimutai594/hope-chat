import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import "dotenv/config";
import { createCommandRouter } from "./commands.js";
import { createServer } from "./server.js";
import type {
  CommandHandler,
  PairingChallenge,
  PairingStore,
  PluginModule,
} from "./types.js";

function createPairingStore(): PairingStore {
  const challenges = new Map<
    string,
    { phone: string; code: string; expiresAt: number }
  >();
  let linkedPhone: string | null = null;

  return {
    snapshot: () => ({ linked: Boolean(linkedPhone), phone: linkedPhone }),
    createChallenge(phone: string): PairingChallenge {
      const challengeId = crypto.randomUUID();
      const code = String(crypto.randomInt(100000, 999999));
      challenges.set(challengeId, {
        phone,
        code,
        expiresAt: Date.now() + 5 * 60_000,
      });
      return { challengeId, code, expiresInSeconds: 300 };
    },
    verify(challengeId: string, code: string) {
      const entry = challenges.get(challengeId);
      if (
        !entry ||
        entry.expiresAt < Date.now() ||
        entry.code !== String(code || "")
      ) {
        return null;
      }
      challenges.delete(challengeId);
      linkedPhone = entry.phone;
      return { phone: linkedPhone };
    },
  };
}

async function loadPlugins(
  pluginsDir = path.resolve("plugins")
): Promise<Map<string, CommandHandler>> {
  const commands = new Map<string, CommandHandler>();
  if (!fs.existsSync(pluginsDir)) return commands;

  const files = fs
    .readdirSync(pluginsDir)
    .filter((f) => f.endsWith(".js") || f.endsWith(".ts"))
    .sort();

  for (const file of files) {
    try {
      const mod = (await import(
        pathToFileURL(path.join(pluginsDir, file)).href
      )) as Partial<PluginModule>;
      if (mod.name && typeof mod.run === "function") {
        commands.set(mod.name.toLowerCase(), mod.run);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[hopechat] failed loading plugin ${file}:`, msg);
    }
  }
  return commands;
}

export async function startHopeChat() {
  const plugins = await loadPlugins();
  const handleMessage = createCommandRouter(plugins);
  const app = createServer({
    handleMessage,
    pairingStore: createPairingStore(),
    verifyToken: process.env.VERIFY_TOKEN ?? "",
    appSecret: process.env.APP_SECRET ?? "",
  });
  const port = Number(process.env.PORT ?? 3000);
  return app.listen(port, () => console.log(`[hopechat] listening on :${port}`));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  startHopeChat().catch((err) => {
    console.error("[hopechat] fatal startup error:", err);
    process.exit(1);
  });
}
