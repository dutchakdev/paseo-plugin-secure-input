import type { PluginClientContext, PluginHostProps } from "@getpaseo/plugin/client";
import { useRpc, useTranslation } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { pendingRequest } from "../shared/contracts";
import { RequestDialog } from "./dialog";
import { messages } from "./messages";
import { pollDelay, shownFor, type Waiting } from "../shared/pending";
import { tone } from "./tone";

/** What a host that draws items above the composer gives one. The SDK this package is built on does not declare it yet. */
export type PillProps = PluginHostProps & { agentId: string };

/** Adds the reminder where the host has a place above the composer; returns the cleanup. */
export function addPendingPill(client: PluginClientContext): () => void {
  const host = client as unknown as { addComposerPillItem?(item: { id: string; title: string; Component: typeof PendingPill }): () => void };
  return host.addComposerPillItem?.({ id: "pending", title: "Secure input", Component: PendingPill }) ?? (() => undefined);
}

/**
 * The reminder above the composer: while the agent of the open chat waits for a value, one bar with a button that
 * opens the same form the row in the chat opens. The row, and anything else in the chat's list, gets buried under
 * later messages; this is outside the list and does not move.
 */
export function PendingPill({ agentId, theme, host, layout }: PillProps) {
  const { t } = useTranslation(messages);
  const colors = tone(theme.colors);
  // The host's row of pills scrolls sideways and gives its items no width: on a phone the bar takes the screen's, or its button would be off it.
  const screen = useWindowDimensions();
  const read = useRpc(pendingRequest);
  const latestRead = useRef(read);
  latestRead.current = read;
  const [held, setHeld] = useState<Waiting | null>(null);
  const [form, setForm] = useState<{ agentId: string; requestId: string; session: number } | null>(null);
  const openSession = shownFor(form, agentId)?.session ?? null;

  // Asked again when the form closes, so that the bar leaves with the answer and not a poll later.
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const ask = (): void => {
      latestRead.current({ agentId }).then(
        ({ requestId, name }) => {
          if (!current) return;
          failures = 0;
          setHeld(requestId === null ? null : { agentId, requestId, name });
          timer = setTimeout(ask, pollDelay(0));
        },
        () => {
          if (!current) return;
          failures += 1;
          timer = setTimeout(ask, pollDelay(failures));
        },
      );
    };
    ask();
    return () => {
      current = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [agentId, openSession]);

  const waiting = shownFor(held, agentId);
  const opened = shownFor(form, agentId);

  return (
    <>
      {waiting === null ? null : (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            ...(layout.compact ? { width: screen.width - 32 } : { flexShrink: 1, maxWidth: "100%" }),
            paddingVertical: 6,
            paddingLeft: 10,
            paddingRight: 6,
            borderWidth: 1,
            borderRadius: 10,
            borderColor: colors.accent,
            backgroundColor: colors.raised,
          }}
        >
          <Icon name="ShieldCheck" size={16} color={colors.accent} />
          <Text numberOfLines={2} style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flexShrink: 1, flexGrow: layout.compact ? 1 : 0 }}>
            {waiting.name === null ? t("footer.needsUnnamed") : t("footer.needs", { name: waiting.name })}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setForm({ agentId, requestId: waiting.requestId, session: Date.now() })}
            style={{ minHeight: 36, paddingHorizontal: 14, justifyContent: "center", borderRadius: 8, backgroundColor: colors.accent }}
          >
            <Text style={{ color: colors.onAccent, fontSize: 13, fontWeight: "600" }}>{t("footer.enter")}</Text>
          </Pressable>
        </View>
      )}
      {opened === null ? null : (
        <RequestDialog
          key={`${opened.requestId}:${opened.session}`}
          requestId={opened.requestId}
          session={opened.session}
          onClose={() => setForm(null)}
          theme={theme}
          host={host}
          layout={layout}
        />
      )}
    </>
  );
}
