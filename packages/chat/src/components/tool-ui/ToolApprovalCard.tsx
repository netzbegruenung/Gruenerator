'use client';

import { ShieldQuestion, Check, X, Clock } from 'lucide-react';
import { memo, useState } from 'react';

import { useReadonlyMode } from '../../context/ReadonlyModeContext';
import { getProductPhrase } from '../../lib/instanceState';
import {
  REJECT_REASON_MAX_LENGTH,
  REJECT_REASON_PLACEHOLDER,
  TOOL_APPROVAL_OPTIONS,
  approvalDecidedLabel,
  approvalDetailLines,
  internalApprovalDisplay,
  isApprovalDecided,
  type ToolApprovalState,
} from '../../lib/toolApproval';
import { formatNamespacedToolLabel } from '../../lib/toolMappings';
import { useUserProfileStore } from '../../stores/userProfileStore';
import { field, inkButton, mono, paper } from '../assistant-ui/elements/surfaces';

export { type ToolApprovalState };

/**
 * Presentation follows the Elements surface tokens (`paper`, `field`,
 * `inkButton`, `mono`) rather than vendoring `elements-permission-grant`
 * verbatim. Upstream's PermissionGrant is built around a `reach: string[]`
 * ("this grants …") and a session/always/denied `GrantScope` — we have neither:
 * our gate carries three options of its own (allow-once / allow-always /
 * reject-once) and no capability-reach data. Taking the component would have
 * meant inventing a reach list to fill it, so we take the token layer, which is
 * the part that actually makes it look like the rest of the Elements.
 */

interface ToolApprovalCardProps {
  toolName: string;
  args: Record<string, unknown>;
  approval: ToolApprovalState;
  title?: string;
  serverName?: string;
  respondToApproval: (response: { approved: boolean; optionId?: string; reason?: string }) => void;
}

export const ToolApprovalCard = memo(function ToolApprovalCard({
  toolName,
  args,
  approval,
  title,
  serverName,
  respondToApproval,
}: ToolApprovalCardProps) {
  const [busy, setBusy] = useState(false);
  // Im geteilten Chat entscheidet nur, wer den Chat führt (der Server antwortet sonst 403).
  const readonly = useReadonlyMode();
  const locale = useUserProfileStore((s) => (s.locale === 'de-AT' ? 'de-AT' : 'de-DE'));
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const internal = internalApprovalDisplay(toolName);
  const label = title ?? internal?.title ?? formatNamespacedToolLabel(toolName, serverName);
  const decided = isApprovalDecided(approval);

  if (decided) {
    const denied = approval.approved === false || approval.resolution !== undefined;
    const Icon = approval.resolution ? Clock : denied ? X : Check;
    return (
      <div className="my-2 text-sm">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/5 px-2.5 py-1">
          <Icon className={`h-3.5 w-3.5 ${denied ? 'text-foreground-muted' : 'text-primary'}`} />
          <span className="font-medium text-foreground">{label}</span>
          <span className="text-foreground-muted">&middot;</span>
          <span className="text-foreground-muted">{approvalDecidedLabel(approval)}</span>
        </div>
      </div>
    );
  }

  const respond = (approved: boolean, optionId: string): void => {
    setBusy(true);
    respondToApproval({ approved, optionId });
  };
  const reject = (): void => {
    setBusy(true);
    const trimmed = reason.trim();
    respondToApproval({
      approved: false,
      optionId: 'reject-once',
      ...(trimmed ? { reason: trimmed } : {}),
    });
  };

  const argEntries = Object.entries(args ?? {});
  const details = serverName ? [] : approvalDetailLines(toolName, args ?? {}, locale);

  return (
    <div className={`my-5 rounded-[20px] px-4 py-3.5 ${paper}`}>
      <div className="mb-2 flex items-start gap-2.5">
        <span className="bg-foreground/[0.05] flex size-7 shrink-0 items-center justify-center rounded-lg text-primary">
          <ShieldQuestion className="size-3.5" />
        </span>
        <div>
          <p className="text-[13.5px] font-medium text-foreground">{label} ausführen?</p>
          <p className="mt-0.5 text-xs text-foreground-muted">
            {serverName
              ? `${serverName} ist ein verbundener Dienst — der Aufruf verlässt ${getProductPhrase()}.`
              : (internal?.description ?? 'Dieses Werkzeug wirkt über die Antwort hinaus.')}
          </p>
        </div>
      </div>

      {details.length > 0 && (
        <ul className="m-0 mb-3 ms-[38px] max-h-60 list-none overflow-auto p-0 text-sm text-foreground">
          {details.map((line) => (
            <li key={line} className="py-0.5">
              {line}
            </li>
          ))}
        </ul>
      )}

      {argEntries.length > 0 && (
        <details className="mb-3 ms-[38px]">
          <summary className={`cursor-pointer ${mono} text-muted-foreground hover:text-foreground`}>
            Übergabewerte anzeigen
          </summary>
          <pre
            className={`mt-1.5 max-h-48 overflow-auto rounded-xl p-2 text-xs text-foreground ${field}`}
          >
            {JSON.stringify(args, null, 2)}
          </pre>
        </details>
      )}

      {readonly ? (
        <p className="ms-[38px] text-xs text-foreground-muted">Wartet auf Bestätigung</p>
      ) : rejecting ? (
        <div className="ms-[38px] flex flex-col gap-2">
          <textarea
            aria-label="Begründung für die Ablehnung"
            placeholder={REJECT_REASON_PLACEHOLDER}
            maxLength={REJECT_REASON_MAX_LENGTH}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className={`w-full resize-none rounded-xl p-2 text-xs text-foreground ${field}`}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={reject}
              disabled={busy}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60 ${inkButton}`}
            >
              <X className="h-3.5 w-3.5" />
              Ablehnen
            </button>
            <button
              type="button"
              onClick={() => setRejecting(false)}
              disabled={busy}
              className="text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground/90 h-8 cursor-pointer rounded-full px-3 text-xs font-medium transition-[background-color,color,scale] duration-150 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Abbrechen
            </button>
          </div>
        </div>
      ) : (
        <div className="ms-[38px] flex flex-wrap items-center gap-2">
          {TOOL_APPROVAL_OPTIONS.map((option) => {
            const isPrimary = option.id === 'allow-once';
            return (
              <button
                key={option.id}
                type="button"
                onClick={() =>
                  option.kind === 'reject-once' ? setRejecting(true) : respond(true, option.id)
                }
                disabled={busy}
                title={'description' in option ? option.description : undefined}
                className={
                  isPrimary
                    ? `inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60 ${inkButton}`
                    : 'text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground/90 h-8 cursor-pointer rounded-full px-3 text-xs font-medium transition-[background-color,color,scale] duration-150 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-60'
                }
              >
                {isPrimary && <Check className="h-3.5 w-3.5" />}
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
