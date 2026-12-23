import { buildCommandCatalog } from "./command-catalog.js";
import type { CommandHandler } from "./types.js";

const units = {
  km2mi: (km: number): string => `${(km * 0.621371).toFixed(4)} mi`,
  mi2km: (mi: number): string => `${(mi * 1.609344).toFixed(4)} km`,
  temp: (raw: string): string => {
    const match = raw.trim().match(/^(-?\d+(?:\.\d+)?)\s*([cf])$/i);
    if (!match) return "Usage: .temp 30C or .temp 86F";
    const val = Number(match[1]);
    return match[2].toLowerCase() === "c"
      ? `${val}°C = ${((val * 9) / 5 + 32).toFixed(1)}°F`
      : `${val}°F = ${(((val - 32) * 5) / 9).toFixed(1)}°C`;
  },
};

export function createCommandRouter(
  extraCommands: Map<string, CommandHandler> = new Map()
): (text: string) => Promise<string | null> {
  const catalog = buildCommandCatalog();

  const builtins = new Map<string, CommandHandler>([
    [
      "menu",
      () =>
        `HopeChat (${catalog.size + 5} cmds): .menu .calc .temp .km2mi .mi2km | own1..own250, gen1..gen450, fun1..fun450, img1..img400, grp1..grp450`,
    ],
    [
      "km2mi",
      ([v]) => {
        const n = Number(v);
        return Number.isFinite(n) && v !== undefined ? units.km2mi(n) : "Usage: .km2mi 10";
      },
    ],
    [
      "mi2km",
      ([v]) => {
        const n = Number(v);
        return Number.isFinite(n) && v !== undefined ? units.mi2km(n) : "Usage: .mi2km 10";
      },
    ],
    ["temp", (args) => units.temp(args.join(""))],
    [
      "calc",
      (args) => {
        const expr = args.join(" ");
        if (!/^[0-9+\-*/().\s]+$/.test(expr) || !expr.trim()) return "Usage: .calc 12 * 4";
        return String(Function(`"use strict"; return (${expr});`)());
      },
    ],
  ]);

  return async function handleMessage(text: string): Promise<string | null> {
    const trimmed = (text || "").trim();
    if (!trimmed.startsWith(".")) return null;

    const [rawCmd, ...args] = trimmed.slice(1).trim().split(/\s+/);
    const cmd = (rawCmd || "").toLowerCase();

    const handler =
      extraCommands.get(cmd) ?? builtins.get(cmd) ?? catalog.get(cmd)?.handler;

    if (!handler) return `Unknown command .${cmd}. Send .menu`;
    return handler(args);
  };
}
