import { describe, expect, it } from "vitest";
import { POLL_CAP_MS, POLL_MS, pollDelay, shownFor } from "../shared/pending";
import { TTL_MS } from "../server/core/registry";
import { nameInSettings } from "../server/paseo/bot-name";
import { agent, asking, harness } from "./registry-harness";
import { pendingRequest } from "../shared/contracts";

describe("the reminder above a composer", () => {
  it("backs off while the daemon refuses, up to the cap", () => {
    expect([pollDelay(0), pollDelay(1), pollDelay(20)]).toEqual([POLL_MS, POLL_MS * 2, POLL_CAP_MS]);
  });

  it("shows nothing that was answered about another chat", () => {
    const held = { agentId: "a", requestId: "r", name: null };
    expect([shownFor(held, "a"), shownFor(held, "b"), shownFor(null, "a")]).toEqual([held, null, null]);
  });

  it("reads a bot's name, and nothing from a file that is not the settings", () => {
    const text = JSON.stringify({ values: { bots: [{ id: "bot-x", name: "Ada", soul: "s" }] } });
    expect([nameInSettings(text, "bot-x"), nameInSettings(text, "bot-y"), nameInSettings("{", "bot-x")]).toEqual(["Ada", null, null]);
  });

  it("lets no key and no reason ride along in the answer", () => {
    expect(pendingRequest.output.safeParse({ requestId: null, name: null, keys: ["X"] }).success).toBe(false);
  });
});

describe("Registry.pendingFor", () => {
  it("names the request of that agent alone, and only while it waits", async () => {
    const h = harness();
    const { requestId } = await h.registry.create(agent("agent-1"), asking);
    expect([h.registry.pendingFor("agent-1"), h.registry.pendingFor("agent-2")]).toEqual([requestId, null]);
    await h.registry.decline(requestId);
    expect(h.registry.pendingFor("agent-1")).toBeNull();
    await h.registry.create(agent("agent-1"), asking);
    h.clock.now += TTL_MS + 1;
    expect(h.registry.pendingFor("agent-1")).toBeNull();
  });
});
