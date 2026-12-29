import {
  contextWindowFillSegments,
  contextWindowRemainingTokens,
  contextWindowTone,
  type ContextWindowSnapshot,
} from "@t3tools/client-runtime/state/context-window";
import { useGT } from "gt-react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { ContextFillBar } from "./ContextFillBar";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";

export function ComposerContextGlance(props: {
  readonly usage: ContextWindowSnapshot;
  readonly size: ComposerControlSize;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const remainingTokens = contextWindowRemainingTokens(props.usage);
  const remaining =
    remainingTokens === null
      ? formatContextWindowTokens(props.usage.usedTokens, locale)
      : formatContextWindowTokens(remainingTokens, locale);
  const usedPercent =
    props.usage.usedPercentage === null
      ? null
      : Math.round(Math.max(0, Math.min(100, props.usage.usedPercentage)));
  const fill = usedPercent ?? 0;
  const tone = contextWindowTone(usedPercent);
  const usageTone = tone === "default" ? null : tone;
  const segments = contextWindowFillSegments(props.usage);
  const label = remainingTokens === null ? remaining : gt`${{ remaining }} left`;

  return (
    <ComposerControl
      type="button"
      size={props.size}
      data-chat-context-glance="true"
      onClick={props.onOpen}
      aria-label={gt`Open context details. ${{ label }}`}
      className="gap-1.5"
    >
      <ContextFillBar
        fill={fill}
        segments={segments}
        tone={usageTone}
        muted
        className="h-1.5 w-8"
      />
      <span data-composer-control-label className="tabular-nums">
        {label}
      </span>
    </ComposerControl>
  );
}
