import { describe, it, expect } from 'vitest';

import { approvalGateEnabled, approvalScopeKey, evaluateApproval } from './approvalPolicy.js';
import { createToolApprovalGate } from './toolApprovalGate.js';

import type { ToolOrigin } from './types.js';

const mcpOrigin: ToolOrigin = {
  kind: 'mcp',
  serverId: '11111111-2222-3333-4444-555555555555',
  remoteToolName: 'create_page',
};
const managedOrigin: ToolOrigin = {
  kind: 'managed',
  serverId: 'bahn',
  remoteToolName: 'timetable',
};

const empty = new Set<string>();

describe('approvalScopeKey', () => {
  it('trennt verbundene, betriebene und interne Werkzeuge', () => {
    expect(approvalScopeKey('m11111111__create_page', mcpOrigin)).toBe(
      'mcp:11111111-2222-3333-4444-555555555555/create_page'
    );
    expect(approvalScopeKey('bahn__timetable', managedOrigin)).toBe('managed:bahn/timetable');
    expect(approvalScopeKey('web_search', null)).toBe('internal/web_search');
  });

  it('hängt am Server, nicht am gekürzten Namensraum-Präfix', () => {
    // Das Präfix ist auf 8 Zeichen gekürzt; zwei Server könnten kollidieren.
    const other: ToolOrigin = { ...mcpOrigin, serverId: '11111111-9999-0000-0000-000000000000' };
    expect(approvalScopeKey('m11111111__create_page', mcpOrigin)).not.toBe(
      approvalScopeKey('m11111111__create_page', other)
    );
  });
});

describe('evaluateApproval', () => {
  it('fragt bei Konnektor-Werkzeugen, auch bei den betriebenen', () => {
    for (const origin of [mcpOrigin, managedOrigin]) {
      const verdict = evaluateApproval({
        toolName: 'x',
        origin,
        allowlist: empty,
      });
      expect(verdict.required).toBe(true);
    }
  });

  it('erlässt die Frage bei einem betriebenen Werkzeug, das nur liest', () => {
    const verdict = evaluateApproval({
      toolName: 'bahn__timetable',
      origin: { ...managedOrigin, readOnlyHint: true },
      allowlist: empty,
    });
    expect(verdict).toEqual({ required: false, reason: 'managed_read_only' });
  });

  it('glaubt denselben Hinweis einem fremden Server nicht', () => {
    // Der Kern der Sache: ein per URL eingefügter Server darf sich sein eigenes
    // Gatter nicht abschalten können, egal was er annotiert.
    const verdict = evaluateApproval({
      toolName: 'm11111111__create_page',
      origin: { ...mcpOrigin, readOnlyHint: true },
      allowlist: empty,
    });
    expect(verdict.required).toBe(true);
  });

  it('fragt weiter, wenn der Hinweis fehlt oder false ist', () => {
    // Fehlend heisst „nichts gesagt", nicht „nein" — beides bleibt beim Status quo.
    for (const readOnlyHint of [undefined, false]) {
      const verdict = evaluateApproval({
        toolName: 'bahn__timetable',
        origin: { ...managedOrigin, ...(readOnlyHint != null ? { readOnlyHint } : {}) },
        allowlist: empty,
      });
      expect(verdict.required).toBe(true);
    }
  });

  it('lässt interne Werkzeuge durch', () => {
    const verdict = evaluateApproval({
      toolName: 'web_search',
      origin: null,
      allowlist: empty,
    });
    expect(verdict).toEqual({ required: false, reason: 'internal' });
  });

  it('fragt nicht doppelt, wo confirm_action schon fragt', () => {
    const verdict = evaluateApproval({
      toolName: 'documents',
      origin: null,
      allowlist: empty,
    });
    expect(verdict).toEqual({ required: false, reason: 'confirm_action_gated' });
  });

  it('respektiert die dauerhafte Freigabe', () => {
    const allowlist = new Set([approvalScopeKey('x', mcpOrigin)]);
    const verdict = evaluateApproval({
      toolName: 'x',
      origin: mcpOrigin,
      allowlist,
    });
    expect(verdict).toEqual({ required: false, reason: 'allowlisted' });
  });
});

describe('tabelle_auswerten', () => {
  it('fragt vor dem ersten Lauf', () => {
    expect(evaluateApproval({ toolName: 'tabelle_auswerten', allowlist: new Set() })).toEqual({
      required: true,
      scopeKey: 'internal/tabelle_auswerten',
    });
  });

  it('fragt nicht mehr nach „Immer erlauben"', () => {
    const verdict = evaluateApproval({
      toolName: 'tabelle_auswerten',
      allowlist: new Set(['internal/tabelle_auswerten']),
    });
    expect(verdict.required).toBe(false);
  });
});

describe('nuudel_umfrage_anlegen', () => {
  it('fragt wie ein Konnektor-Werkzeug, das Lesen nicht', () => {
    expect(evaluateApproval({ toolName: 'nuudel_umfrage_anlegen', allowlist: new Set() })).toEqual({
      required: true,
      scopeKey: 'internal/nuudel_umfrage_anlegen',
    });
    for (const toolName of ['nuudel_umfrage_bearbeiten', 'nuudel_umfrage_loeschen']) {
      expect(evaluateApproval({ toolName, allowlist: new Set() })).toEqual({
        required: true,
        scopeKey: `internal/${toolName}`,
      });
    }
    expect(evaluateApproval({ toolName: 'nuudel_umfrage_lesen', allowlist: new Set() })).toEqual({
      required: false,
      reason: 'internal',
    });
  });
});

describe('Terminumfragen', () => {
  it('fragt, wo andere etwas merken oder Antworten verloren gehen', () => {
    const asks = (toolName: string) =>
      evaluateApproval({ toolName, allowlist: new Set() }).required;
    for (const name of ['antworten', 'teilen', 'festlegen', 'loeschen']) {
      expect(asks(`terminumfrage_${name}`), name).toBe(true);
    }
    for (const name of ['anlegen', 'bearbeiten', 'kalender_abgleichen']) {
      expect(asks(`terminumfrage_${name}`), name).toBe(false);
    }
    expect(asks('terminumfragen_lesen')).toBe(false);
  });
});

describe('Meetings', () => {
  it('fragt vor dem Schreiben, nicht vor dem Lesen', () => {
    const asks = (toolName: string) =>
      evaluateApproval({ toolName, allowlist: new Set() }).required;
    expect(asks('meeting_aufgaben_uebernehmen')).toBe(true);
    expect(asks('meeting_teilen')).toBe(true);
    for (const name of ['anlegen', 'bearbeiten', 'loeschen']) {
      expect(asks(`termin_${name}`), name).toBe(true);
    }
    expect(asks('meetings_lesen')).toBe(false);
    expect(asks('kalender_lesen')).toBe(false);
  });
});

describe('site_veroeffentlichen', () => {
  it('fragt vor dem Veröffentlichen, Lesen und Entwurf ändern nicht', () => {
    expect(evaluateApproval({ toolName: 'site_veroeffentlichen', allowlist: new Set() })).toEqual({
      required: true,
      scopeKey: 'internal/site_veroeffentlichen',
    });
    for (const toolName of ['sites_lesen', 'site_anlegen', 'site_bearbeiten']) {
      expect(evaluateApproval({ toolName, allowlist: new Set() })).toEqual({
        required: false,
        reason: 'internal',
      });
    }
  });
});

describe('approvalGateEnabled', () => {
  it('an, wenn Konnektoren laufen und jemand angemeldet ist', () => {
    expect(approvalGateEnabled({ disableMcp: false, userId: 'u1', toolNames: [] })).toBe(true);
  });

  it('aus ohne angemeldete Person', () => {
    expect(
      approvalGateEnabled({ disableMcp: false, userId: null, toolNames: ['tabelle_auswerten'] })
    ).toBe(false);
  });

  it('aus bei disableMcp ohne internes Pflichtwerkzeug im Katalog', () => {
    expect(approvalGateEnabled({ disableMcp: true, userId: 'u1', toolNames: ['web_search'] })).toBe(
      false
    );
  });

  it('an bei disableMcp, sobald tabelle_auswerten im Katalog ist — sonst liefe Code ungefragt', () => {
    expect(
      approvalGateEnabled({
        disableMcp: true,
        userId: 'u1',
        toolNames: ['web_search', 'tabelle_auswerten'],
      })
    ).toBe(true);
  });
});

describe('createToolApprovalGate', () => {
  const gateFor = (over: Partial<Parameters<typeof createToolApprovalGate>[0]> = {}) =>
    createToolApprovalGate({
      enabled: true,
      allowlist: empty,
      originFor: () => mcpOrigin,
      ...over,
    });

  it('hält den Aufruf zurück und bricht den Zug ab', () => {
    const gate = gateFor();
    expect(gate.signal.aborted).toBe(false);
    expect(gate.hold({ toolName: 'x', stepId: 'c1', args: { a: 1 } })).toBe(true);
    expect(gate.signal.aborted).toBe(true);
    expect(gate.pending()).toHaveLength(1);
    expect(gate.pending()[0]).toMatchObject({ toolCallId: 'c1', toolName: 'x', args: { a: 1 } });
  });

  it('sammelt parallele Geschwister desselben Model-Steps ein', () => {
    const gate = gateFor();
    gate.hold({ toolName: 'x', stepId: 'c1', args: {} });
    gate.hold({ toolName: 'y', stepId: 'c2', args: {} });
    expect(gate.pending().map((c) => c.toolCallId)).toEqual(['c1', 'c2']);
  });

  it('verbraucht eine Einmal-Freigabe genau einmal', () => {
    const scopeKey = approvalScopeKey('x', mcpOrigin);
    const gate = gateFor({ grantedOnce: new Map([[scopeKey, 1]]) });
    expect(gate.hold({ toolName: 'x', stepId: 'c1', args: {} })).toBe(false);
    expect(gate.hold({ toolName: 'x', stepId: 'c2', args: {} })).toBe(true);
  });

  it('weist ein gerade abgelehntes Werkzeug ab, statt erneut zu fragen', () => {
    const gate = gateFor({ deniedOnce: new Set([approvalScopeKey('x', mcpOrigin)]) });
    expect(gate.refusal('x')).toMatch(/gerade abgelehnt/);
    // Andere Werkzeuge desselben Zugs fragen weiter.
    const other = gateFor({
      deniedOnce: new Set([approvalScopeKey('x', mcpOrigin)]),
      originFor: (name) => (name === 'x' ? mcpOrigin : managedOrigin),
    });
    expect(other.refusal('bahn__timetable')).toBeNull();
    expect(gateFor().refusal('x')).toBeNull();
  });

  it('hält gar nichts zurück, solange der Schalter aus ist', () => {
    const gate = gateFor({ enabled: false });
    expect(gate.hold({ toolName: 'x', stepId: 'c1', args: {} })).toBe(false);
    expect(gate.hasPending()).toBe(false);
  });

  // #7057: Zwei Karten desselben Werkzeugs, eine freigegeben, eine abgelehnt.
  it('lässt den freigegebenen Aufruf durch, wenn eine Schwester-Karte desselben Werkzeugs abgelehnt wurde', () => {
    const scopeKey = approvalScopeKey('x', mcpOrigin);
    const gate = gateFor({
      grantedOnce: new Map([[scopeKey, 1]]),
      deniedOnce: new Set([scopeKey]),
      approvedCallIds: new Set(['c1']),
      deniedCallIds: new Set(['c2']),
    });
    // Der abgelehnte Aufruf wird abgewiesen …
    expect(gate.refusal('x', 'c2')).toMatch(/gerade abgelehnt/);
    // … der freigegebene läuft durch, ohne das Gate zu passiert.
    expect(gate.refusal('x', 'c1')).toBeNull();
    expect(gate.hold({ toolName: 'x', stepId: 'c1', args: {} })).toBe(false);
  });

  it('weist den abgelehnten Aufruf ab, auch wenn eine Scope-Freigabe noch übrig ist', () => {
    const scopeKey = approvalScopeKey('x', mcpOrigin);
    const gate = gateFor({
      grantedOnce: new Map([[scopeKey, 1]]),
      deniedOnce: new Set([scopeKey]),
      approvedCallIds: new Set(['c1']),
      deniedCallIds: new Set(['c2']),
    });
    // Die Scope-Freigabe darf nicht den abgelehnten Aufruf durchlassen:
    // `refusal` fängt ihn ab, bevor `hold` überhaupt daran kommt.
    expect(gate.refusal('x', 'c2')).toMatch(/gerade abgelehnt/);
    // Der freigegebene Schwester-Aufruf läuft trotzdem durch.
    expect(gate.refusal('x', 'c1')).toBeNull();
    expect(gate.hold({ toolName: 'x', stepId: 'c1', args: {} })).toBe(false);
  });

  it('fällt ohne toolCallId auf die Scope-Ebene zurück (Abwärtskompatibilität)', () => {
    const scopeKey = approvalScopeKey('x', mcpOrigin);
    const gate = gateFor({ deniedOnce: new Set([scopeKey]) });
    expect(gate.refusal('x')).toMatch(/gerade abgelehnt/);
    expect(gate.refusal('x', 'unbekannt')).toMatch(/gerade abgelehnt/);
  });

  it('lässt einen aufruf-genau freigegebenen Aufruf durch, auch ohne Scope-Freigabe', () => {
    const gate = gateFor({ approvedCallIds: new Set(['c1']) });
    expect(gate.refusal('x', 'c1')).toBeNull();
    expect(gate.hold({ toolName: 'x', stepId: 'c1', args: {} })).toBe(false);
    // Ein anderer Aufruf desselben Werkzeugs wird weiterhin zurückgehalten.
    expect(gate.hold({ toolName: 'x', stepId: 'c2', args: {} })).toBe(true);
  });

  it('verbraucht je freigegebenem Aufruf eine Scope-Freigabe, ein dritter Aufruf fragt neu', () => {
    const gate = gateFor({
      grantedOnce: new Map([[approvalScopeKey('x', mcpOrigin), 2]]),
      approvedCallIds: new Set(['c1', 'c2']),
    });
    expect(gate.hold({ toolName: 'x', stepId: 'c1', args: {} })).toBe(false);
    expect(gate.hold({ toolName: 'x', stepId: 'c2', args: {} })).toBe(false);
    expect(gate.refusal('x', 'c3')).toBeNull();
    expect(gate.hold({ toolName: 'x', stepId: 'c3', args: {} })).toBe(true);
  });
});

describe('a gate that waits for a preview', () => {
  const gate = (enabled = true) =>
    createToolApprovalGate({ enabled, allowlist: new Set(), originFor: () => null });

  it('tells whether it would hold, without using up a grant', () => {
    const granted = createToolApprovalGate({
      enabled: true,
      allowlist: new Set(),
      originFor: () => null,
      grantedOnce: new Map([['internal/termin_loeschen', 1]]),
    });
    expect(granted.wouldHold('termin_loeschen')).toBe(false);
    expect(granted.hold({ toolName: 'termin_loeschen', stepId: 'c1', args: {} })).toBe(false);
    expect(granted.wouldHold('termin_loeschen')).toBe(true);
    expect(gate(false).wouldHold('termin_loeschen')).toBe(false);
  });

  it('aborts only once every preview is done, so no sibling drops out', () => {
    const held = gate();
    const release = held.defer();
    held.hold({ toolName: 'meeting_teilen', stepId: 'c1', args: {} });
    expect(held.signal.aborted).toBe(false);
    held.hold({ toolName: 'termin_loeschen', stepId: 'c2', args: {} });
    release();
    expect(held.signal.aborted).toBe(true);
    expect(held.pending()).toHaveLength(2);
  });
});
