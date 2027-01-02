/**
 * Gate: while true, Mail-Eingang is for instance admins only, whatever stage or
 * grant early access stores. Read in `services/earlyAccess/earlyAccess.ts` (the
 * effective stage of `mail-eingang` is `admins`, so incoming mails of everybody
 * else are dropped and „Next“ offers nothing) and in `routes.ts` (non-admins get
 * 403 on every `/api/mail-inbox` route). Opening = set it to false; from then on
 * the stage under `/admin/next` decides.
 */
export const MAIL_INBOX_ADMIN_ONLY: boolean = true;
