/**
 * Die drei Antragsgrün-Aufträge (Seite anlegen, Antrag einreichen, Tagesordnung
 * setzen) samt der Übersetzung ihrer Fehler in Text für die Person. Aufrufer:
 * der Chat nach dem Klick auf die Karte (`confirmController`) und der MCP-Server
 * nach `confirm=true` — beide sagen dasselbe, weil der Text hier an einer Stelle steht.
 */
import { createLogger } from '../../../utils/logger.js';
import { FormStepError, OrderRefused } from '../../webForms/formClient.js';

import { loginRefusalText } from './session.js';
import {
  orderAntragsgruenAgenda,
  orderAntragsgruenMotion,
  orderAntragsgruenSite,
} from './sites.js';

const log = createLogger('antragsgruenOrders');

/** Eine Absage mit fertigem Text für die Person; alles andere wirft weiter. */
export class OrderFailed extends Error {
  readonly userText: string;
  constructor(userText: string) {
    super(userText);
    this.name = 'OrderFailed';
    this.userText = userText;
  }
}

export interface OrderDone {
  message: string;
  url?: string;
}

const NOT_ADMIN_ANYMORE =
  'Du bist auf dieser Seite nicht mehr Admin (mit der E-Mail-Adresse deines Grünerator-Kontos). Darum handelt der Grünerator dort nicht mehr für dich.';

/** Gemeinsamer Anfang jeder Fehlerabbildung: bekannte Absagen werden zu `OrderFailed`. */
function refuseKnown(err: unknown): void {
  if (err instanceof OrderRefused) throw new OrderFailed(err.message);
  const loginText = loginRefusalText(err);
  if (loginText) throw new OrderFailed(loginText);
}

type SiteOrderArg = Parameters<typeof orderAntragsgruenSite>[1];
type MotionOrderArg = Parameters<typeof orderAntragsgruenMotion>[1];
type AgendaEntriesArg = Parameters<typeof orderAntragsgruenAgenda>[2];

export async function runSiteOrder(userId: string, order: SiteOrderArg): Promise<OrderDone> {
  try {
    const site = await orderAntragsgruenSite(userId, order);
    const agendaNote =
      site.agendaSet === false
        ? ' Die Tagesordnung konnte nicht gesetzt werden; sag mir Bescheid, dann versuche ich es noch einmal.'
        : '';
    const adminEmailNote = site.adminEmailHandedOver
      ? ''
      : ' Die Admin-E-Mail-Adresse der Veranstaltung steht noch auf dem Grünerator; trag unter „Einstellungen" deine eigene ein, sonst gehen Antworten auf Mails der Seite an uns.';
    return {
      message: `Die Antragsgrün-Seite **„${order.title}"** steht unter ${site.url}. Antragsgrün schickt dir gleich eine Mail mit deinen Zugangsdaten an ${site.inviteeEmail}.${agendaNote}${adminEmailNote}`,
      url: site.url,
    };
  } catch (err) {
    refuseKnown(err);
    if (err instanceof FormStepError) {
      log.warn(
        `[antragsgruen-site] step=${err.step} site=${err.createdUrl ?? '-'}: ${err.message}`
      );
      throw new OrderFailed(
        err.step === 'check-subdomain'
          ? `Die Adresse „${order.subdomain}" ist bei Antragsgrün schon vergeben. Nimm eine andere.`
          : err.createdUrl
            ? `Die Seite steht unter ${err.createdUrl}, aber dich dort als Admin einzutragen hat nicht geklappt. Das holen wir von Hand nach.`
            : 'Antragsgrün hat das Anlegen nicht angenommen. Es wurde nichts angelegt.'
      );
    }
    throw err;
  }
}

export async function runAgendaOrder(
  userId: string,
  subdomain: string,
  entries: AgendaEntriesArg
): Promise<OrderDone> {
  try {
    const items = await orderAntragsgruenAgenda(userId, subdomain, entries);
    return { message: `Die Tagesordnung steht: ${items.length} Punkte.` };
  } catch (err) {
    refuseKnown(err);
    if (err instanceof FormStepError) {
      log.warn(`[antragsgruen-agenda] step=${err.step}: ${err.message}`);
      throw new OrderFailed(
        err.step === 'revoked'
          ? 'Der Grünerator ist auf dieser Seite nicht mehr Admin — jemand hat ihn ausgetragen.'
          : err.step === 'not-admin'
            ? NOT_ADMIN_ANYMORE
            : 'Antragsgrün hat die Tagesordnung nicht übernommen. Es wurde nichts geändert.'
      );
    }
    throw err;
  }
}

export async function runMotionOrder(userId: string, order: MotionOrderArg): Promise<OrderDone> {
  try {
    const motion = await orderAntragsgruenMotion(userId, order);
    return {
      message: `Der Antrag **„${order.title}"** ist eingereicht (${motion.status || 'ungeprüft'}).`,
      ...(motion.url && { url: motion.url }),
    };
  } catch (err) {
    refuseKnown(err);
    if (err instanceof FormStepError) {
      log.warn(`[antragsgruen-motion] step=${err.step}: ${err.message}`);
      throw new OrderFailed(
        err.step === 'revoked'
          ? 'Der Grünerator ist auf dieser Seite nicht mehr Admin — jemand hat ihn ausgetragen. Darum reicht er dort nichts mehr ein.'
          : err.step === 'not-admin'
            ? NOT_ADMIN_ANYMORE
            : err.step === 'create' || err.step === 'motion-type' || err.step === 'agenda-item'
              ? `Antragsgrün hat den Antrag nicht angenommen: ${err.message}`
              : 'Antragsgrün war nicht erreichbar oder hat unerwartet geantwortet. Es wurde nichts eingereicht.'
      );
    }
    throw err;
  }
}
