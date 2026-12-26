import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { sanitizeText } from "../../shared/sanitize";
import { within } from "./bounded";

type PaseoApi = Parameters<Parameters<PluginServerContext["handle"]>[1]>[1]["paseo"];

/** The label `@oliexe/paseo-bots` puts on the chats of a bot. */
const BOT_LABEL = "paseo-bots.bot";
const NAME_MAX = 80;
const LOOK_MS = 2_000;

/** The name of bot `botId` in the text of paseo-bots' settings file; null for anything that does not read as one. */
export function nameInSettings(text: string, botId: string): string | null {
  try {
    const parsed = JSON.parse(text) as { values?: { bots?: unknown }; bots?: unknown };
    const bots = parsed.values?.bots ?? parsed.bots;
    if (!Array.isArray(bots)) return null;
    const found = bots.find((bot: unknown) => (bot as { id?: unknown } | null)?.id === botId) as { name?: unknown } | undefined;
    return typeof found?.name === "string" ? sanitizeText(found.name, NAME_MAX) || null : null;
  } catch {
    return null;
  }
}

/** The display name of the bot an agent is a chat of, where paseo-bots is installed; null otherwise. Never rejects. */
export async function botName(agentId: string, paseo: PaseoApi, home = process.env.PASEO_HOME || join(homedir(), ".paseo")): Promise<string | null> {
  try {
    const snapshot = await within(LOOK_MS, () => paseo.agents.ref(agentId).refresh());
    const botId = (snapshot as { agent?: { labels?: Record<string, string> } } | null | undefined)?.agent?.labels?.[BOT_LABEL];
    if (!botId) return null;
    return nameInSettings(await readFile(join(home, "plugin-settings", "paseo-bots", "bots.json"), "utf8"), botId);
  } catch {
    return null;
  }
}
