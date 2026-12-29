/**
 * What a restricted product puts in place of an agent's shipped copy. The id
 * stays (it is compared in many places); the prompt text comes from the
 * product's content directory, not from here.
 */
import { type ProductId } from '../products/index.js';

import { type Agent } from './types.js';

const GREENDESK_UNIVERSAL: Partial<Agent> = {
  title: 'Assistent',
  description: 'Schreibt Texte und arbeitet mit deinen Dokumenten, Notebooks und dem Web.',
  tags: ['Texte', 'Kommunikation'],
  plugins: [],
  openingMessage:
    'Hallo! Ich helfe dir bei Texten und bei der Arbeit mit deinen Dokumenten. Was möchtest du tun?',
  welcomeQuestion: 'Hallo {firstName}, womit kann ich helfen?',
  openingQuestions: [
    'Schreibe einen Newsletter an unsere Mitglieder',
    'Erstelle eine Einladung zu unserer Mitgliederversammlung',
    'Mach aus meinen Notizen ein Protokoll',
    'Formuliere eine Stellungnahme zu einem Vorhaben in unserer Gemeinde',
  ],
  localized: {},
  fewShotExamples: [],
  author: 'Greendesk',
};

/** The editor agents keep their title and tools; their examples name the party. */
const GREENDESK_EDITOR: Partial<Agent> = {
  plugins: [],
  localized: {},
  fewShotExamples: [],
  author: 'Greendesk',
};

const GREENDESK_AGENTS: Readonly<Record<string, Partial<Agent>>> = {
  'gruenerator-universal': GREENDESK_UNIVERSAL,
  'gruenerator-docs-editor': {
    ...GREENDESK_EDITOR,
    openingQuestions: [
      'Fass das Dokument kurz zusammen',
      'Was haben wir hier konkret beschlossen?',
      'Kürze den ersten Absatz',
    ],
  },
  'gruenerator-sheets-editor': GREENDESK_EDITOR,
  'gruenerator-presentations-editor': GREENDESK_EDITOR,
  'gruenerator-boards-editor': GREENDESK_EDITOR,
};

export function agentForProduct<T extends Agent>(agent: T, productId: ProductId): T {
  return productId === 'greendesk' ? { ...agent, ...GREENDESK_AGENTS[agent.identifier] } : agent;
}
