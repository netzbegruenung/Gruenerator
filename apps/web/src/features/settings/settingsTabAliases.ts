import { type SettingsTab } from './settingsDialogStore';

/**
 * Namen, die es mal gab — geteilte Links sollen nicht ins Leere laufen, und die
 * Suche findet über sie den Reiter, in dem das Gesuchte heute steht.
 *
 * Nur die *Aliasse* stehen hier. Die kanonischen Schlüssel kommen aus
 * `SETTINGS_TABS`, das der Compiler über `Record<SettingsTab, …>` vollständig
 * hält: eine von Hand gepflegte Zweitliste driftete sonst beim nächsten neuen
 * Reiter wieder ab — `/settings/datenschutz`, `/settings/websites` und
 * `/settings/barrierefreiheit` landeten so auf Allgemein.
 */
export const TAB_ALIASES: Record<string, SettingsTab> = {
  profil: 'allgemein',
  // Bis zum 21.12.2026 ein eigener Bereich, jetzt mit den Reisekosten in „Reisen & Briefe".
  briefe: 'reisekosten',
  briefkoepfe: 'reisekosten',
  verbindungen: 'wolke',
  mcp: 'konnektoren',
  // Bis zum 16.11.2026 ein eigener Bereich, jetzt über dem Verbrauch in der Nutzung.
  baeume: 'nutzung',
  // Bis zum 28.08.2026 ein eigener Bereich, in „Datenschutz & Barrierefreiheit"
  // aufgegangen, seit 17.11.2026 die Gruppe „Bedienungshilfen" in Allgemein.
  barrierefreiheit: 'allgemein',
  // Bis zum 03.12.2026 eigene Bereiche, jetzt Abschnitte in „Wolke & Grüne Tools".
  antragsgruen: 'wolke',
  // Vom 11.11. bis 03.12.2026 ein eigener Bereich, dann eine Zeile in Allgemein;
  // seit 24.12.2026 schreibt Groala das Briefing, eingestellt wird es bei den Friends.
  tagesbriefing: 'friends',
  nuudel: 'wolke',
};

/**
 * Aliasse, die nur umleiten: die Suche führt sie nicht. „Tagesbriefing“ findet
 * die Zeile von Groala, und die nur, wer Groala hat.
 */
export const REDIRECT_ONLY_ALIASES: readonly string[] = ['tagesbriefing'];
