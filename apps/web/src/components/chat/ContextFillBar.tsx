import type {
  ContextWindowFillSegment,
  ContextWindowFillSegmentId,
} from "@t3tools/client-runtime/state/context-window";
import { contextWindowHasFillBreakdown } from "@t3tools/client-runtime/state/context-window";

import { cn } from "../../lib/utils";

export type ContextFillTone = "error" | "warning" | null;

export function contextFillSegmentClass(
  id: ContextWindowFillSegmentId,
  tone: ContextFillTone,
  muted = false,
): string {
  if (id === "other") {
    if (tone === "error") return "bg-error";
    if (tone === "warning") return "bg-warning";
    return muted ? "bg-muted-foreground" : "bg-foreground/80";
  }
  if (id === "cachedInput") return "bg-muted-foreground/55";
  if (id === "output") return "bg-info";
  return muted ? "bg-foreground/70" : "bg-foreground/85";
}

export function ContextFillBar(props: {
  readonly fill: number | null;
  readonly segments: ReadonlyArray<ContextWindowFillSegment>;
  readonly tone: ContextFillTone;
  readonly tick?: number | null;
  readonly muted?: boolean;
  readonly className?: string;
  readonly minFillPx?: number;
}) {
  const fill = props.fill;
  const stacked = contextWindowHasFillBreakdown(props.segments);
  const stackedFill = props.segments.reduce((sum, segment) => sum + segment.percent, 0);
  const width = Math.max(fill ?? 0, 0);
  const minPx = props.minFillPx ?? 0;
  return (
    <span
      className={cn(
        "relative inline-block overflow-hidden rounded-full bg-muted-foreground/20 forced-colors:outline",
        props.className,
      )}
    >
      {width > 0 ? (
        stacked ? (
          <span
            className="absolute inset-y-0 start-0 flex overflow-hidden rounded-full"
            style={{ width: minPx > 0 ? `max(${width}%, ${minPx}px)` : `${Math.max(width, 2)}%` }}
          >
            {props.segments.map((segment) => (
              <span
                key={segment.id}
                data-context-fill-segment={segment.id}
                className={cn(
                  "h-full forced-colors:bg-[Highlight]",
                  contextFillSegmentClass(segment.id, props.tone, props.muted),
                )}
                style={{ width: `${stackedFill > 0 ? (segment.percent / stackedFill) * 100 : 0}%` }}
              />
            ))}
          </span>
        ) : (
          <span
            className={cn(
              "absolute inset-y-0 start-0 rounded-full forced-colors:bg-[Highlight]",
              contextFillSegmentClass("other", props.tone, props.muted),
            )}
            style={{ width: minPx > 0 ? `max(${width}%, ${minPx}px)` : `${Math.max(width, 2)}%` }}
          />
        )
      ) : null}
      {props.tick != null ? (
        <span
          aria-hidden
          className="absolute inset-y-0 w-px -translate-x-1/2 bg-foreground/75"
          style={{ left: `clamp(0.5px, ${props.tick}%, calc(100% - 0.5px))` }}
        />
      ) : null}
    </span>
  );
}
