import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { useGT, useLocale, useMessages } from "gt-react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import { formatContextWindowCompactionMessage } from "./compaction.logic";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { UsageRow, type UsageTone } from "./ThreadDetailsUsage";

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

function contextTone(used: number | null): UsageTone {
  if (used === null) return null;
  if (used >= 90) return "error";
  if (used >= 80) return "warning";
  return null;
}

function contextTick(usage: ContextWindowSnapshot, maxTokens: number | null): number | null {
  const threshold = usage.autoCompactThreshold ?? null;
  return maxTokens !== null && threshold !== null && threshold > 0 && threshold < maxTokens
    ? (threshold / maxTokens) * 100
    : null;
}

function formatContextCost(cost: { readonly amount: number; readonly currency: string }): string {
  const fractionDigits = Math.abs(cost.amount) > 0 && Math.abs(cost.amount) < 0.01 ? 4 : 2;
  return `${cost.currency} ${cost.amount.toFixed(fractionDigits)}`;
}

function firstReported(...values: Array<number | null | undefined>): number | null {
  for (const value of values) {
    if (value != null) return value;
  }
  return null;
}

/** Current conversation context: fill, remaining room, and whatever token details the provider reported. */
export function ThreadDetailsContext({
  usage,
  compact,
}: {
  readonly usage: ContextWindowSnapshot;
  readonly compact: boolean;
}) {
  const maxTokens = contextMaxTokens(usage);
  const used = contextUsedPercent(usage, maxTokens);
  const threshold = usage.autoCompactThreshold ?? null;
  const tick = contextTick(usage, maxTokens);
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const formattingLocale = useFormattingLocale();
  const usedTokens = formatContextWindowTokens(usage.usedTokens, formattingLocale);
  const tone = contextTone(used);
  const compactValue =
    maxTokens !== null
      ? `${usedTokens} / ${formatContextWindowTokens(maxTokens, formattingLocale)}`
      : usedTokens;

  if (compact) {
    const { inputTokens = null, cachedInputTokens = null, outputTokens = null } = usage;
    // NVDA splits browse mode lines at 100 characters, so the spoken details stay shorter than the tooltip.
    const description = [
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

  const remainingTokens = usage.remainingTokens;
  const remaining =
    remainingTokens !== null
      ? formatContextWindowTokens(remainingTokens, formattingLocale)
      : maxTokens !== null
        ? formatContextWindowTokens(Math.max(0, maxTokens - usage.usedTokens), formattingLocale)
        : null;
  const inputTokens = firstReported(usage.lastInputTokens, usage.inputTokens);
  const cachedInputTokens = firstReported(usage.lastCachedInputTokens, usage.cachedInputTokens);
  const outputTokens = firstReported(usage.lastOutputTokens, usage.outputTokens);
  const reasoningTokens = firstReported(
    usage.lastReasoningOutputTokens,
    usage.reasoningOutputTokens,
  );
  const lastTurn =
    usage.lastInputTokens !== null ||
    usage.lastCachedInputTokens !== null ||
    usage.lastOutputTokens !== null ||
    usage.lastReasoningOutputTokens !== null;
  const details = [
    inputTokens !== null
      ? { label: gt({ context: "context window input tokens" })`Input`, value: inputTokens }
      : null,
    cachedInputTokens !== null
      ? {
          label: gt({ context: "context window cached input tokens" })`Cached`,
          value: cachedInputTokens,
        }
      : null,
    outputTokens !== null
      ? { label: gt({ context: "context window output tokens" })`Output`, value: outputTokens }
      : null,
    reasoningTokens !== null
      ? {
          label: gt({ context: "context window reasoning tokens" })`Reasoning`,
          value: reasoningTokens,
        }
      : null,
  ].filter((row) => row !== null);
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
        used !== null ? (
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
        ) : null
      }
    >
      <div className="flex flex-col gap-2 px-2.5">
        <div
          className="relative h-1.5 overflow-hidden rounded-full bg-muted-foreground/20"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={used ?? undefined}
          aria-label={
            used !== null
              ? gt`Context: ${{ used }}% used`
              : gt`Context: ${{ usedTokens }} tokens used`
          }
        >
          {used !== null && used > 0 ? (
            <span
              className={cn(
                "absolute inset-y-0 left-0 rounded-full",
                tone === "error"
                  ? "bg-error"
                  : tone === "warning"
                    ? "bg-warning"
                    : "bg-muted-foreground",
              )}
              style={{ width: `${Math.max(used, 2)}%` }}
            />
          ) : null}
          {tick !== null ? (
            <span
              aria-hidden
              className="absolute inset-y-0 w-px -translate-x-1/2 bg-foreground/75"
              style={{ left: `clamp(0.5px, ${tick}%, calc(100% - 0.5px))` }}
            />
          ) : null}
        </div>
        <div className="flex items-baseline justify-between gap-3 text-xs">
          <span className="min-w-0 truncate font-medium tabular-nums text-foreground/80">
            {maxTokens !== null
              ? `${usedTokens} / ${formatContextWindowTokens(maxTokens, formattingLocale)}`
              : usedTokens}
          </span>
          {remaining !== null ? (
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {gt`${{ remaining }} left`}
            </span>
          ) : (
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {gt`${{ usedTokens }} used`}
            </span>
          )}
        </div>
        {maxTokens !== null ? (
          <p className="sr-only">
            {gt`${{ used: usage.usedTokens.toLocaleString(locale) }} of ${{ max: maxTokens.toLocaleString(locale) }} tokens`}
          </p>
        ) : (
          <p className="sr-only">
            {gt`${{ usedTokens: usage.usedTokens.toLocaleString(locale) }} tokens used`}
          </p>
        )}
        {details.length > 0 || processedTokens !== null ? (
          <div className="flex flex-col gap-1">
            {lastTurn && details.length > 0 ? (
              <p className="text-2xs text-muted-foreground">
                {gt({ context: "token counts from the latest provider turn" })`Last turn`}
              </p>
            ) : null}
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-2xs">
              {details.map((row) => (
                <div key={row.label} className="flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="truncate text-muted-foreground">{row.label}</dt>
                  <dd className="shrink-0 font-medium tabular-nums text-foreground/80">
                    {formatContextWindowTokens(row.value, formattingLocale)}
                  </dd>
                </div>
              ))}
              {processedTokens !== null ? (
                <div className="col-span-2 flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="truncate text-muted-foreground">
                    {gt({ context: "context window tokens processed so far" })`Processed`}
                  </dt>
                  <dd className="shrink-0 font-medium tabular-nums text-foreground/80">
                    {formatContextWindowTokens(processedTokens, formattingLocale)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}
        {extras.length > 0 ? (
          <p className="text-2xs text-muted-foreground">{extras.join(" · ")}</p>
        ) : null}
        {threshold !== null && threshold > 0 ? (
          <p className="text-pretty text-2xs text-muted-foreground">
            {formatContextWindowCompactionMessage(threshold, m, locale)}
          </p>
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}
