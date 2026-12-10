import { type AuthFailureVerdict } from '@ggraphic/collab';
import { COLLAB_AUTH_FAILURE_CODES, type CollabAuthFailureCode } from '@gruenerator/contracts';

interface AuthFailure extends AuthFailureVerdict {
  /** Shown to the person; null where the page needs no message (a retry, a site draft). */
  message: string | null;
}

/**
 * What a refusal code of `services/hocuspocus` means here. `durable`: retrying gains nothing
 * until the person reloads or logs in again. `dropLocalCache`: the document is gone or no
 * longer ours, so its offline copy goes too.
 */
const AUTH_FAILURES: Record<CollabAuthFailureCode, AuthFailure> = {
  deleted: { message: 'Dieses Dokument wurde gelöscht.', durable: true, dropLocalCache: true },
  denied: {
    message: 'Du hast keinen Zugriff mehr auf dieses Dokument.',
    durable: true,
    dropLocalCache: true,
  },
  not_public: {
    message: 'Dieses Dokument ist nicht öffentlich zugänglich.',
    durable: true,
    dropLocalCache: false,
  },
  session: {
    message: 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.',
    durable: true,
    dropLocalCache: false,
  },
  transient: { message: null, durable: false, dropLocalCache: false },
  site_refused: { message: null, durable: true, dropLocalCache: false },
};

/** A Hocuspocus service before #6434 sent this for every refusal. */
const LEGACY_REFUSAL = 'permission-denied';

function failureOf(reason: string): AuthFailure | null {
  if (reason === LEGACY_REFUSAL) return AUTH_FAILURES.denied;
  const code = COLLAB_AUTH_FAILURE_CODES.find((known) => known === reason);
  return code ? AUTH_FAILURES[code] : null;
}

export function getAuthErrorMessage(authError: string): string | null {
  const failure = failureOf(authError);
  if (!failure) console.warn('[Collab] Unhandled auth error reason:', authError);
  return failure?.message ?? null;
}

/** An unknown reason stays durable: better a dead room than a silent retry loop. */
export function classifyAuthFailure(reason: string): AuthFailureVerdict {
  const failure = failureOf(reason);
  return failure
    ? { durable: failure.durable, dropLocalCache: failure.dropLocalCache }
    : { durable: true, dropLocalCache: false };
}
