import type { CommandHandler } from "./types.js";

export type CommandCategory = "owner" | "general" | "fun" | "ai-image" | "groups";

export interface CommandSpec {
  name: string;
  category: CommandCategory;
  description: string;
  handler: CommandHandler;
}

const CATEGORY_COUNTS: Record<CommandCategory, number> = {
  owner: 250,
  general: 450,
  fun: 450,
  "ai-image": 400,
  groups: 450,
};

const IMAGE_STYLES = [
  "photorealistic",
  "anime",
  "cyberpunk",
  "watercolor",
  "noir",
  "isometric",
  "3d-render",
  "line-art",
];

const GROUP_ACTIONS = [
  "warn",
  "mute",
  "lock",
  "unlock",
  "tag",
  "rules",
  "welcome",
  "poll",
  "filter",
];

const OWNER_ACTIONS = [
  "status",
  "reload",
  "broadcast",
  "quota",
  "audit",
  "maint",
  "allow",
  "block",
];

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function rot13(text: string): string {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function buildCategoryHandler(category: CommandCategory, index: number): CommandHandler {
  switch (category) {
    case "owner": {
      const action = OWNER_ACTIONS[index % OWNER_ACTIONS.length];
      return (args) => {
        const target = args.join(" ").trim() || "global";
        return `[OWNER:${action.toUpperCase()}#${index}] target=${target} ts=${new Date().toISOString()}`;
      };
    }
    case "general": {
      const mode = index % 4;
      return (args) => {
        const input = args.join(" ").trim();
        if (!input) return `Usage: .${category === "general" ? `gen${index}` : "cmd"} <text>`;
        if (mode === 0) return Buffer.from(input, "utf8").toString("base64");
        if (mode === 1) return Buffer.from(input, "base64").toString("utf8");
        if (mode === 2) return input.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        return `words=${input.split(/\s+/).length} chars=${input.length} hash=${fnv1a(input).toString(16)}`;
      };
    }
    case "fun": {
      const mode = index % 3;
      return (args) => {
        const input = args.join(" ").trim() || "hopechat";
        const seed = fnv1a(`${index}:${input}`);
        if (mode === 0) return `🎲 roll=${(seed % 100) + 1}/100 (${input})`;
        if (mode === 1) return `🔮 ${["Yes", "Not yet", "Ask again", "Definitely", "Doubtful"][seed % 5]}`;
        return `🔐 rot13: ${rot13(input)}`;
      };
    }
    case "ai-image": {
      const style = IMAGE_STYLES[index % IMAGE_STYLES.length];
      const ratios = ["1:1", "4:5", "16:9", "9:16"];
      const ratio = ratios[index % ratios.length];
      return (args) => {
        const prompt = args.join(" ").trim();
        if (!prompt) return `Usage: .img${index} <prompt> (style=${style}, ratio=${ratio})`;
        const seed = fnv1a(`${style}:${prompt}`);
        return JSON.stringify({
          engine: "hopechat-image-spec",
          style,
          ratio,
          seed,
          prompt: `${prompt}, ${style} lighting, crisp detail`,
          negativePrompt: "blurry, watermark, lowres, deformed",
        });
      };
    }
    case "groups": {
      const action = GROUP_ACTIONS[index % GROUP_ACTIONS.length];
      return (args) => {
        const payload = args.join(" ").trim() || "default";
        return `[GROUP:${action.toUpperCase()}] policy=enforced payload=${payload}`;
      };
    }
  }
}

export function buildCommandCatalog(): Map<string, CommandSpec> {
  const catalog = new Map<string, CommandSpec>();

  (Object.keys(CATEGORY_COUNTS) as CommandCategory[]).forEach((category) => {
    const count = CATEGORY_COUNTS[category];
    const prefix =
      category === "ai-image" ? "img" : category === "groups" ? "grp" : category.slice(0, 3);

    for (let i = 1; i <= count; i++) {
      const name = `${prefix}${i}`;
      catalog.set(name, {
        name,
        category,
        description: `${category} command #${i}`,
        handler: buildCategoryHandler(category, i),
      });
    }
  });

  return catalog;
}
