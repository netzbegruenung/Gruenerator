/**
 * Schreiben in eine Wolke-Freigabe — nur, wo die Person es erlaubt hat.
 *
 * `CloudRoot.writable` ist die eine Erlaubnis: eigene, aktive Verbindung mit
 * eingeschaltetem „Lesen und ablegen". Jede Methode
 * prüft sie zuerst; Chat, Bestätigungskarte und MCP gehen alle hier durch.
 *
 * Was es gibt: Ordner anlegen (mit fehlenden Zwischenordnern), eine neue Datei
 * ablegen, umbenennen, verschieben, und einen Aufräum-Plan aus diesen
 * Schritten der Reihe nach ausführen. Was es nicht gibt: löschen und
 * überschreiben. Ein belegter Dateiname bekommt „ (2)", „ (3)" …; ein belegtes
 * Ziel beim Verschieben ist ein Fehler, damit nichts still woanders landet.
 */
import { productText } from '../../utils/productText.js';
import { CloudPathError, assertRootRelativePath } from '../../utils/validation/cloudPaths.js';
import { NextcloudHttpError, statusOf } from '../api-clients/nextcloudApiClient.js';
import { NextcloudWriteClient, type WriteOutcome } from '../api-clients/nextcloudWriteClient.js';

import type { ShareAccess } from '../api-clients/nextcloudApiClient.js';
import type { CloudRoot } from './types.js';

/** Die Verbindung erlaubt kein Schreiben (kein Haken, geteilt, inaktiv). */
export class CloudWriteForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudWriteForbiddenError';
  }
}

/** Wie viele Schritte ein Aufräum-Plan höchstens haben darf. */
export const CLOUD_REORGANIZE_MAX_OPS = 50;

/** Wie viele „ (n)"-Varianten ein Dateiname höchstens probiert. */
const MAX_NAME_ATTEMPTS = 20;

/**
 * Die Rechtebuchstaben, die eine Wurzel für den Haken tragen muss: Datei (C)
 * und Ordner (K) anlegen, umbenennen (N), verschieben (V).
 */
const REQUIRED_PERMISSIONS = ['C', 'K', 'N', 'V'] as const;

export function permissionsAllowWriting(permissions: string | null): boolean {
  if (!permissions) return false;
  return REQUIRED_PERMISSIONS.every((letter) => permissions.includes(letter));
}

export type CloudWriteOp =
  | { op: 'create_folder'; path: string }
  | { op: 'move'; from: string; to: string }
  | { op: 'rename'; path: string; newName: string };

export interface CloudReorganizeResult {
  done: string[];
  /** Gesetzt, wenn ein Schritt scheiterte; die folgenden liefen nicht mehr. */
  failed?: { index: number; step: string; reason: string };
  skipped: number;
}

/** Was der Writer vom Netz braucht — im Test gefälscht. */
export interface WriteClientLike {
  createFolder(path: string): Promise<WriteOutcome>;
  putNew(path: string, body: Buffer, mimeType: string | null): Promise<WriteOutcome>;
  move(from: string, to: string): Promise<WriteOutcome>;
}

export interface NextcloudShareWriterDeps {
  createClient(access: ShareAccess): Promise<WriteClientLike>;
}

function parentOf(path: string): string {
  return path.split('/').slice(0, -1).join('/');
}

/** Ein einzelner Datei- oder Ordnername, kein Pfad. */
function safeName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..' || /[/\\]/.test(trimmed)) {
    throw new CloudPathError(`„${name}" ist kein gültiger Name (ohne Schrägstriche, nicht leer).`);
  }
  return trimmed;
}

/** `Bericht.docx` → `Bericht (2).docx`; Ordner und Namen ohne Endung bekommen das Suffix ans Ende. */
export function numberedName(name: string, n: number): string {
  if (n <= 1) return name;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
}

/** Ein Schritt in einer Zeile, für Karte, Antwort und Protokoll. */
export function describeOp(op: CloudWriteOp): string {
  if (op.op === 'create_folder') return `Ordner anlegen: ${op.path}`;
  if (op.op === 'move') return `Verschieben: ${op.from} → ${op.to}`;
  return `Umbenennen: ${op.path} → ${op.newName}`;
}

/** Ergebnis eines Aufräum-Plans als Antwort: was erledigt ist, was nicht, und warum. */
export function summarizeReorganize(result: CloudReorganizeResult, where: string): string {
  const lines = [
    result.done.length
      ? `In „${where}" erledigt (${result.done.length}):\n${result.done.map((d) => `- ${d}`).join('\n')}`
      : `In „${where}" wurde nichts geändert.`,
  ];
  if (result.failed) {
    lines.push(
      `Angehalten bei Schritt ${result.failed.index + 1} (${result.failed.step}): ${result.failed.reason}` +
        (result.skipped ? ` ${result.skipped} weitere Schritte liefen nicht mehr.` : '')
    );
  }
  return lines.join('\n\n');
}

/** Ein Schreibfehler als Satz, der der Person bzw. dem Modell weiterhilft. */
export function describeWriteError(err: unknown): string {
  if (err instanceof CloudWriteForbiddenError || err instanceof CloudPathError) return err.message;
  const status = statusOf(err);
  if (status === 401 || status === 403) {
    return 'Die Freigabe erlaubt das Schreiben nicht (mehr). In Nextcloud muss der Ordner mit „Bearbeiten erlauben" geteilt sein.';
  }
  if (status === 404) return 'Die Datei oder der Ordner wurde unter diesem Pfad nicht gefunden.';
  if (status === 409) return 'Der übergeordnete Ordner fehlt.';
  if (status === 423) return 'Die Datei ist in Nextcloud gerade gesperrt (wird bearbeitet).';
  if (status === 507) return 'In der Nextcloud ist kein Speicherplatz mehr frei.';
  if (err instanceof NextcloudHttpError) {
    return `Nextcloud hat das Schreiben abgelehnt (HTTP ${status ?? '?'}).`;
  }
  return err instanceof Error ? err.message : String(err);
}

export class NextcloudShareWriter {
  constructor(private readonly deps: NextcloudShareWriterDeps) {}

  private async clientFor(root: CloudRoot): Promise<WriteClientLike> {
    if (root.providerId !== 'nextcloud-share') {
      throw new CloudWriteForbiddenError(productText('Schreiben gibt es nur für Wolke-Freigaben.'));
    }
    if (root.writable !== true || root.origin !== 'own') {
      throw new CloudWriteForbiddenError(
        root.origin === 'group'
          ? 'Diese Verbindung ist über ein Projekt geteilt; dort schreiben darf nur, wem sie gehört.'
          : productText(
              'Für diese Verbindung ist das Schreiben nicht eingeschaltet. Die Person schaltet es unter Einstellungen → Wolke mit „Lesen und ablegen" ein.'
            )
      );
    }
    return this.deps.createClient({ shareLink: root.secret, password: root.password ?? null });
  }

  /** Ordner samt fehlender Zwischenordner. `created: false` heißt: gab es schon. */
  async createFolder(root: CloudRoot, path: string): Promise<{ path: string; created: boolean }> {
    const target = assertRootRelativePath(path);
    if (!target) throw new CloudPathError('create_folder braucht einen Ordnerpfad.');
    const client = await this.clientFor(root);
    return { path: target, created: await this.#ensureFolder(client, target) };
  }

  async #ensureFolder(client: WriteClientLike, folder: string): Promise<boolean> {
    let created = false;
    const segments = folder.split('/').filter(Boolean);
    for (let i = 1; i <= segments.length; i++) {
      const outcome = await client.createFolder(segments.slice(0, i).join('/'));
      if (i === segments.length) created = outcome === 'done';
    }
    return created;
  }

  /**
   * Eine NEUE Datei ablegen; der Ordner wird bei Bedarf angelegt. Ist der Name
   * belegt, bekommt sie einen freien („Name (2).docx"). Liefert den Pfad, unter
   * dem sie wirklich liegt.
   */
  async saveFile(
    root: CloudRoot,
    folder: string,
    name: string,
    body: Buffer,
    mimeType: string | null
  ): Promise<{ path: string }> {
    const dir = assertRootRelativePath(folder);
    const fileName = safeName(name);
    const client = await this.clientFor(root);
    if (dir) await this.#ensureFolder(client, dir);
    for (let n = 1; n <= MAX_NAME_ATTEMPTS; n++) {
      const path = [dir, numberedName(fileName, n)].filter(Boolean).join('/');
      if ((await client.putNew(path, body, mimeType)) === 'done') return { path };
    }
    throw new CloudPathError(
      `Für „${fileName}" war nach ${MAX_NAME_ATTEMPTS} Versuchen kein freier Name zu finden.`
    );
  }

  /** Verschieben; der Zielordner wird bei Bedarf angelegt. Ein belegtes Ziel ist ein Fehler. */
  async move(root: CloudRoot, from: string, to: string): Promise<{ path: string }> {
    const client = await this.clientFor(root);
    return this.#move(client, from, to);
  }

  async #move(client: WriteClientLike, from: string, to: string): Promise<{ path: string }> {
    const source = assertRootRelativePath(from);
    const target = assertRootRelativePath(to);
    if (!source || !target) throw new CloudPathError('Verschieben braucht Quelle und Ziel.');
    if (source === target) return { path: target };
    if (target.startsWith(`${source}/`)) {
      throw new CloudPathError(`„${source}" lässt sich nicht in sich selbst verschieben.`);
    }
    const parent = parentOf(target);
    if (parent) await this.#ensureFolder(client, parent);
    if ((await client.move(source, target)) === 'exists') {
      throw new CloudPathError(
        `Unter „${target}" liegt schon etwas; es wurde nichts verschoben oder überschrieben.`
      );
    }
    return { path: target };
  }

  async rename(root: CloudRoot, path: string, newName: string): Promise<{ path: string }> {
    const source = assertRootRelativePath(path);
    const target = [parentOf(source), safeName(newName)].filter(Boolean).join('/');
    const client = await this.clientFor(root);
    return this.#move(client, source, target);
  }

  /**
   * Einen Aufräum-Plan der Reihe nach ausführen. Beim ersten Fehler ist
   * Schluss: was erledigt ist, bleibt (kein Rollback, Verschieben lässt sich
   * zurückverschieben), die Antwort nennt beides.
   */
  async reorganize(root: CloudRoot, ops: CloudWriteOp[]): Promise<CloudReorganizeResult> {
    if (ops.length > CLOUD_REORGANIZE_MAX_OPS) {
      throw new CloudPathError(
        `Höchstens ${CLOUD_REORGANIZE_MAX_OPS} Schritte auf einmal — teile den Plan auf.`
      );
    }
    const client = await this.clientFor(root);
    const done: string[] = [];
    for (const [index, op] of ops.entries()) {
      try {
        if (op.op === 'create_folder') {
          const target = assertRootRelativePath(op.path);
          if (!target) throw new CloudPathError('create_folder braucht einen Ordnerpfad.');
          await this.#ensureFolder(client, target);
        } else if (op.op === 'move') {
          await this.#move(client, op.from, op.to);
        } else {
          const source = assertRootRelativePath(op.path);
          await this.#move(
            client,
            source,
            [parentOf(source), safeName(op.newName)].filter(Boolean).join('/')
          );
        }
        done.push(describeOp(op));
      } catch (err) {
        return {
          done,
          failed: { index, step: describeOp(op), reason: describeWriteError(err) },
          skipped: ops.length - index - 1,
        };
      }
    }
    return { done, skipped: 0 };
  }
}

export const nextcloudShareWriter = new NextcloudShareWriter({
  createClient: (access) => NextcloudWriteClient.create(access),
});
