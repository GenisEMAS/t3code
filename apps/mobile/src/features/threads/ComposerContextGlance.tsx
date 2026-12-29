import {
  contextWindowFillSegments,
  contextWindowHasFillBreakdown,
  contextWindowRemainingTokens,
  contextWindowTone,
  deriveThreadContextWindowSnapshot,
  type ContextWindowFillSegmentId,
} from "@t3tools/client-runtime/state/context-window";
import { formatTokens } from "@t3tools/shared/usageFormat";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { msg, useMessages } from "gt-react-native";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import { useQuietThreadStructure } from "../../state/use-thread-detail";

function fillClass(
  id: ContextWindowFillSegmentId,
  tone: ReturnType<typeof contextWindowTone>,
): string {
  if (id === "other") {
    return tone === "error"
      ? "bg-danger"
      : tone === "warning"
        ? "bg-warning"
        : "bg-foreground-muted";
  }
  if (id === "cachedInput") return "bg-foreground-muted/55";
  if (id === "output") return "bg-primary";
  return "bg-foreground";
}

export function ComposerContextGlance(props: { readonly threadRef: ScopedThreadRef }) {
  const messages = useMessages();
  const locale = useFormattingLocale();
  const structure = useQuietThreadStructure(props.threadRef);
  const usage = deriveThreadContextWindowSnapshot(structure?.projection ?? null);
  if (usage === null) return null;
  const remainingTokens = contextWindowRemainingTokens(usage);
  const label =
    remainingTokens === null
      ? formatTokens(usage.usedTokens, locale)
      : messages(msg`${{ remaining: formatTokens(remainingTokens, locale) }} left`);
  const usedPercent =
    usage.usedPercentage === null
      ? 0
      : Math.round(Math.max(0, Math.min(100, usage.usedPercentage)));
  const tone = contextWindowTone(usedPercent);
  const segments = contextWindowFillSegments(usage);
  const stacked = contextWindowHasFillBreakdown(segments);
  const stackedFill = segments.reduce((sum, segment) => sum + segment.percent, 0);
  const fillWidth = `${Math.max(usedPercent, usedPercent > 0 ? 2 : 0)}%`;

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      className="h-8 shrink-0 flex-row items-center gap-1.5 px-1"
    >
      <View className="h-1.5 w-8 overflow-hidden rounded-full bg-subtle-strong">
        {stacked ? (
          <View
            className="h-full flex-row overflow-hidden rounded-full"
            style={{ width: fillWidth }}
          >
            {segments.map((segment) => (
              <View
                key={segment.id}
                className={`h-full ${fillClass(segment.id, tone)}`}
                style={{
                  width: `${stackedFill > 0 ? (segment.percent / stackedFill) * 100 : 0}%`,
                }}
              />
            ))}
          </View>
        ) : (
          <View
            className={`h-full rounded-full ${fillClass("other", tone)}`}
            style={{ width: fillWidth }}
          />
        )}
      </View>
      <Text className="text-foreground-muted text-xs tabular-nums" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
