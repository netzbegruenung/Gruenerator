/**
 * Die proaktive Nachricht eines Friends auch per Mail — nur, wenn die Person es
 * in den Friend-Einstellungen eingeschaltet hat (`friend_prefs.email`).
 *
 * Bewusst neben `createNotification`: `friend_message` bleibt dort in-app
 * (`IN_APP_ONLY`), weil die allgemeinen Benachrichtigungs-Einstellungen den Typ
 * nicht zeigen; der Schalter dafür ist der im Friend-Tab. Das Sharepic selbst
 * kann der Server noch nicht als Bild rendern (#6482) — die Mail führt deshalb
 * in den Chat.
 */
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { sendNotificationEmail } from '../email/emailService.js';

const log = createLogger('friends:mail');

export async function mailFriendMessage(args: {
  userId: string;
  title: string;
  message: string;
  withSharepic: boolean;
  actionUrl: string;
}): Promise<void> {
  try {
    const rows = (await getPostgresInstance().query(
      `SELECT email, display_name FROM profiles WHERE id = $1`,
      [args.userId]
    )) as Array<{ email: string | null; display_name: string | null }>;
    const email = rows[0]?.email;
    if (!email) {
      log.warn(`friend mail skipped, no address user=${args.userId}`);
      return;
    }
    await sendNotificationEmail({
      recipientEmail: email,
      ...(rows[0]?.display_name && { recipientName: rows[0].display_name }),
      title: args.title,
      body: args.message,
      actionUrl: args.actionUrl,
      actionLabel: args.withSharepic ? 'Sharepic-Entwurf ansehen' : 'Im Chat antworten',
    });
  } catch (error) {
    log.warn(`friend mail failed user=${args.userId}: ${(error as Error).message}`);
  }
}
