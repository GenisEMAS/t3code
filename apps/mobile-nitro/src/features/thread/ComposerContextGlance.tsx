import { useAtomValue } from "@effect/atom-react";
import {
  contextWindowFillSegments,
  contextWindowHasFillBreakdown,
  contextWindowRemainingTokens,
  contextWindowTone,
  deriveThreadContextWindowSnapshot,
  type ContextWindowFillSegmentId,
} from "@t3tools/client-runtime/state/context-window";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { formatTokens } from "@t3tools/shared/usageFormat";
import { msg } from "gt-i18n";
import { Text, View } from "nitro-ui-renderer";

import { useFormattingLocale, useMessages } from "../../i18n/messages.ts";
import { environmentThreadDetails } from "../../state/threads.ts";
import { useTheme } from "../../ui/theme.ts";

function fillColor(
  id: ContextWindowFillSegmentId,
  tone: ReturnType<typeof contextWindowTone>,
  theme: ReturnType<typeof useTheme>,
): string {
  if (id === "other") {
    return tone === "error" ? theme.danger : tone === "warning" ? theme.warning : theme.muted;
  }
  if (id === "cachedInput") return theme.muted;
  if (id === "output") return theme.primary;
  return theme.foreground;
}

export function ComposerContextGlance(props: { readonly threadRef: ScopedThreadRef }) {
  const m = useMessages();
  const locale = useFormattingLocale();
  const theme = useTheme();
  const projection =
    useAtomValue(environmentThreadDetails.quietThreadAtom(props.threadRef))?.projection ?? null;
  const usage = deriveThreadContextWindowSnapshot(projection);
  if (usage === null) return null;
  const remainingTokens = contextWindowRemainingTokens(usage);
  const label =
    remainingTokens === null
      ? formatTokens(usage.usedTokens, locale)
      : m(msg`${{ remaining: formatTokens(remainingTokens, locale) }} left`);
  const usedPercent =
    usage.usedPercentage === null
      ? 0
      : Math.round(Math.max(0, Math.min(100, usage.usedPercentage)));
  const tone = contextWindowTone(usedPercent);
  const segments = contextWindowFillSegments(usage);
  const stacked = contextWindowHasFillBreakdown(segments);
  const stackedFill = segments.reduce((sum, segment) => sum + segment.percent, 0);
  const fillWidth = Math.max(usedPercent, usedPercent > 0 ? 2 : 0) * 0.32;

  return (
    <View
      layout={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 40,
        paddingLeft: 6,
        paddingRight: 6,
        flexShrink: 0,
      }}
    >
      <View
        layout={{ width: 32, height: 6, overflow: "hidden" }}
        style={{ background: theme.iconSubtle, cornerRadius: 3 }}
      >
        {stacked ? (
          <View layout={{ flexDirection: "row", width: fillWidth, height: 6 }}>
            {segments.map((segment) => (
              <View
                key={segment.id}
                layout={{
                  width: stackedFill > 0 ? (segment.percent / stackedFill) * fillWidth : 0,
                  height: 6,
                }}
                style={{ background: fillColor(segment.id, tone, theme) }}
              />
            ))}
          </View>
        ) : (
          <View
            layout={{ width: fillWidth, height: 6 }}
            style={{ background: fillColor("other", tone, theme), cornerRadius: 3 }}
          />
        )}
      </View>
      <Text
        fontSize={13}
        fontWeight="medium"
        color={theme.muted}
        numberOfLines={1}
        iosRenderer="label"
      >
        {label}
      </Text>
    </View>
  );
}
