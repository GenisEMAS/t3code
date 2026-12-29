import {
  contextWindowCompactionTickPercent,
  contextWindowFillSegments,
  contextWindowHasFillBreakdown,
  contextWindowTone,
  contextWindowTurnBreakdown,
  shouldOfferContextCompact,
  type ContextWindowFillSegment,
  type ContextWindowSnapshot,
} from "@t3tools/client-runtime/state/context-window";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { useGT, useLocale, useMessages } from "gt-react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import { formatContextWindowCompactionMessage } from "./compaction.logic";
import { ContextFillBar, contextFillSegmentClass } from "./ContextFillBar";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { UsageRow, type UsageTone } from "./ThreadDetailsUsage";
import { Button } from "../ui/button";

function contextMaxTokens(usage: ContextWindowSnapshot): number | null {
  return usage.maxTokens != null && usage.maxTokens > 0 ? usage.maxTokens : null;
}

function contextUsedPercent(usage: ContextWindowSnapshot, maxTokens: number | null): number | null {
  if (maxTokens === null) return null;
  if (usage.usedPercentage !== null) {
    return Math.round(Math.max(0, Math.min(100, usage.usedPercentage)));
  }
  return Math.round(Math.max(0, Math.min(100, (usage.usedTokens / maxTokens) * 100)));
}

function usageTone(used: number | null): UsageTone {
  const tone = contextWindowTone(used);
  return tone === "default" ? null : tone;
}

function formatContextCost(cost: { readonly amount: number; readonly currency: string }): string {
  const fractionDigits = Math.abs(cost.amount) > 0 && Math.abs(cost.amount) < 0.01 ? 4 : 2;
  return `${cost.currency} ${cost.amount.toFixed(fractionDigits)}`;
}

function fillSegmentLabel(
  id: ContextWindowFillSegment["id"],
  gt: ReturnType<typeof useGT>,
): string {
  if (id === "cachedInput") return gt({ context: "context fill: cached input tokens" })`Cached`;
  if (id === "uncachedInput")
    return gt({ context: "context fill: input tokens that were not cached" })`Uncached`;
  if (id === "input") return gt({ context: "context window input tokens" })`Input`;
  if (id === "output") return gt({ context: "context window output tokens" })`Output`;
  return gt({ context: "context fill: used tokens without a reported split" })`Other`;
}

/** Current conversation context: remaining room, fill, and whatever token details the provider reported. */
export function ThreadDetailsContext({
  usage,
  compact,
  onCompact,
  compactDisabled = false,
}: {
  readonly usage: ContextWindowSnapshot;
  readonly compact: boolean;
  readonly onCompact?: (() => void) | undefined;
  readonly compactDisabled?: boolean;
}) {
  const maxTokens = contextMaxTokens(usage);
  const used = contextUsedPercent(usage, maxTokens);
  const threshold = usage.autoCompactThreshold ?? null;
  const tick = contextWindowCompactionTickPercent(usage);
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const formattingLocale = useFormattingLocale();
  const usedTokens = formatContextWindowTokens(usage.usedTokens, formattingLocale);
  const tone = usageTone(used);
  const compactValue =
    maxTokens !== null
      ? `${usedTokens} / ${formatContextWindowTokens(maxTokens, formattingLocale)}`
      : usedTokens;
  const remainingTokens = usage.remainingTokens;
  const remaining =
    remainingTokens !== null
      ? formatContextWindowTokens(remainingTokens, formattingLocale)
      : maxTokens !== null
        ? formatContextWindowTokens(Math.max(0, maxTokens - usage.usedTokens), formattingLocale)
        : null;
  const turn = contextWindowTurnBreakdown(usage);
  const segments = contextWindowFillSegments(usage);
  const offerCompact =
    shouldOfferContextCompact(used) && onCompact !== undefined && !compactDisabled;

  if (compact) {
    const { inputTokens = null, cachedInputTokens = null, outputTokens = null } = usage;
    // NVDA splits browse mode lines at 100 characters, so the spoken details stay shorter than the tooltip.
    const description = [
      remaining !== null ? gt`${{ remaining }} left` : null,
      maxTokens !== null
        ? gt`${{ used: usedTokens }} of ${{ max: formatContextWindowTokens(maxTokens, formattingLocale) }} tokens`
        : null,
      inputTokens !== null
        ? gt`Input: ${{ tokens: formatContextWindowTokens(inputTokens, formattingLocale) }}`
        : null,
      inputTokens !== null && cachedInputTokens !== null && cachedInputTokens > 0
        ? gt({
            context: "input tokens read from the cache",
          })`Cached: ${{ tokens: formatContextWindowTokens(cachedInputTokens, formattingLocale) }}`
        : null,
      outputTokens !== null
        ? gt`Output: ${{ tokens: formatContextWindowTokens(outputTokens, formattingLocale) }}`
        : null,
      threshold !== null && threshold > 0
        ? gt({
            context: "token count at which the context is compacted automatically",
          })`Compacts at ${{ tokens: formatContextWindowTokens(threshold, formattingLocale) }}`
        : null,
    ].filter((detail) => detail !== null);
    return (
      <ThreadDetailsSection
        headingId="thread-details-context-heading"
        title={gt`Context window`}
        showHeading={false}
        data-thread-details-compact-rows
      >
        <div className="grid grid-cols-[auto_minmax(3rem,1fr)_auto] gap-x-3 text-xs">
          <UsageRow
            label={gt({ context: "context window row label" })`Context`}
            fill={used}
            tone={tone}
            tick={tick}
            segments={segments}
            muted
            value={compactValue}
            ariaValue={used !== null ? gt`${{ used }}% used` : gt`${{ usedTokens }} tokens used`}
            description={description}
            tooltip={
              <>
                <span className="text-foreground">
                  {used !== null
                    ? gt`Context: ${{ used }}% used`
                    : gt`Context: ${{ usedTokens }} tokens used`}
                </span>
                {remaining !== null ? (
                  <span className="text-muted-foreground">{gt`${{ remaining }} left`}</span>
                ) : null}
                {maxTokens !== null ? (
                  <span className="text-muted-foreground">
                    {gt`${{ used: usage.usedTokens.toLocaleString(locale) }} of ${{ max: maxTokens.toLocaleString(locale) }} tokens`}
                  </span>
                ) : null}
                {inputTokens !== null ? (
                  <span className="text-muted-foreground">
                    {cachedInputTokens !== null && cachedInputTokens > 0
                      ? gt`Input: ${{ tokens: inputTokens.toLocaleString(locale) }}, ${{ cached: cachedInputTokens.toLocaleString(locale) }} cached`
                      : gt`Input: ${{ tokens: inputTokens.toLocaleString(locale) }}`}
                  </span>
                ) : null}
                {outputTokens !== null ? (
                  <span className="text-muted-foreground">
                    {gt`Output: ${{ tokens: outputTokens.toLocaleString(locale) }}`}
                  </span>
                ) : null}
                {threshold !== null && threshold > 0 ? (
                  <span className="text-muted-foreground">
                    {formatContextWindowCompactionMessage(threshold, m, locale)}
                  </span>
                ) : null}
              </>
            }
          />
        </div>
      </ThreadDetailsSection>
    );
  }

  const processedTokens =
    usage.totalProcessedTokens != null && usage.totalProcessedTokens > 0
      ? usage.totalProcessedTokens
      : null;
  const extras = [
    usage.toolUses != null && usage.toolUses > 0
      ? gt`${{ count: usage.toolUses.toLocaleString(locale) }} tool calls`
      : null,
    usage.durationMs != null && usage.durationMs > 0 ? formatDuration(usage.durationMs, m) : null,
    usage.cost != null ? formatContextCost(usage.cost) : null,
  ].filter((detail) => detail !== null);

  return (
    <ThreadDetailsSection
      headingId="thread-details-context-heading"
      title={gt`Context window`}
      actions={
        <>
          {used !== null ? (
            <span
              className={cn(
                "text-xs font-medium tabular-nums",
                tone === "error"
                  ? "text-error-foreground"
                  : tone === "warning"
                    ? "text-warning-foreground"
                    : "text-muted-foreground",
              )}
            >
              {gt`${{ used }}%`}
            </span>
          ) : null}
          {offerCompact ? (
            <Button size="xs" variant="outline" onClick={onCompact}>
              {gt`Compact`}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-2 px-2.5">
        <ContextFillBar
          fill={used}
          segments={segments}
          tone={tone}
          tick={tick}
          className="block h-1.5 w-full"
        />
        <div
          className="sr-only"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={used ?? undefined}
          aria-label={
            used !== null
              ? gt`Context: ${{ used }}% used`
              : gt`Context: ${{ usedTokens }} tokens used`
          }
        />
        <div className="flex items-baseline justify-between gap-3 text-xs">
          {remaining !== null ? (
            <span
              className={cn(
                "min-w-0 truncate font-medium tabular-nums",
                tone === "error"
                  ? "text-error-foreground"
                  : tone === "warning"
                    ? "text-warning-foreground"
                    : "text-foreground/80",
              )}
            >
              {gt`${{ remaining }} left`}
            </span>
          ) : (
            <span className="min-w-0 truncate font-medium tabular-nums text-foreground/80">
              {gt`${{ usedTokens }} used`}
            </span>
          )}
          <span className="shrink-0 tabular-nums text-muted-foreground">
            {maxTokens !== null
              ? `${usedTokens} / ${formatContextWindowTokens(maxTokens, formattingLocale)}`
              : usedTokens}
          </span>
        </div>
        {contextWindowHasFillBreakdown(segments) ? (
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-2xs text-muted-foreground">
            {segments.map((segment) => (
              <li key={segment.id} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className={cn("size-1.5 rounded-full", contextFillSegmentClass(segment.id, tone))}
                />
                <span>
                  {fillSegmentLabel(segment.id, gt)} {segment.tokens.toLocaleString(locale)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {threshold !== null && threshold > 0 ? (
          <p className="text-pretty text-2xs text-muted-foreground">
            {formatContextWindowCompactionMessage(threshold, m, locale)}
          </p>
        ) : null}
        {maxTokens !== null ? (
          <p className="sr-only">
            {gt`${{ used: usage.usedTokens.toLocaleString(locale) }} of ${{ max: maxTokens.toLocaleString(locale) }} tokens`}
          </p>
        ) : (
          <p className="sr-only">
            {gt`${{ usedTokens: usage.usedTokens.toLocaleString(locale) }} tokens used`}
          </p>
        )}
        {turn.hasBreakdown || processedTokens !== null ? (
          <div className="flex flex-col gap-1">
            {turn.hasBreakdown ? (
              <p className="text-2xs text-muted-foreground">
                {gt({ context: "token counts from the latest provider turn" })`Last turn`}
              </p>
            ) : null}
            <dl className="flex flex-col gap-1 text-2xs">
              {turn.inputTokens !== null ? (
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="truncate text-muted-foreground">
                    {gt({ context: "context window input tokens" })`Input`}
                  </dt>
                  <dd className="shrink-0 font-medium tabular-nums text-foreground/80">
                    {turn.inputTokens.toLocaleString(locale)}
                  </dd>
                </div>
              ) : null}
              {turn.cachedInputTokens !== null ? (
                <div className="flex min-w-0 items-baseline justify-between gap-2 ps-3">
                  <dt className="truncate text-muted-foreground">
                    {gt({ context: "cached tokens that are part of input" })`of which cached`}
                  </dt>
                  <dd className="shrink-0 font-medium tabular-nums text-foreground/80">
                    {turn.cachedInputTokens.toLocaleString(locale)}
                  </dd>
                </div>
              ) : null}
              {turn.outputTokens !== null ? (
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="truncate text-muted-foreground">
                    {gt({ context: "context window output tokens" })`Output`}
                  </dt>
                  <dd className="shrink-0 font-medium tabular-nums text-foreground/80">
                    {turn.outputTokens.toLocaleString(locale)}
                  </dd>
                </div>
              ) : null}
              {turn.reasoningOutputTokens !== null ? (
                <div className="flex min-w-0 items-baseline justify-between gap-2 ps-3">
                  <dt className="truncate text-muted-foreground">
                    {gt({
                      context: "reasoning tokens that are part of output",
                    })`of which reasoning`}
                  </dt>
                  <dd className="shrink-0 font-medium tabular-nums text-foreground/80">
                    {turn.reasoningOutputTokens.toLocaleString(locale)}
                  </dd>
                </div>
              ) : null}
              {processedTokens !== null ? (
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="truncate text-muted-foreground">
                    {gt({ context: "context window tokens processed so far" })`Processed`}
                  </dt>
                  <dd className="shrink-0 font-medium tabular-nums text-foreground/80">
                    {processedTokens.toLocaleString(locale)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}
        {extras.length > 0 ? (
          <p className="text-2xs text-muted-foreground">{extras.join(" · ")}</p>
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}

export function ThreadDetailsContextWaiting() {
  const gt = useGT();
  return (
    <ThreadDetailsSection headingId="thread-details-context-heading" title={gt`Context window`}>
      <p className="px-2.5 text-xs text-muted-foreground">{gt`No usage reported yet.`}</p>
    </ThreadDetailsSection>
  );
}
