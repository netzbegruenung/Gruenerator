/**
 * Rate Limiting Configuration
 * Centralized configuration for all resource types and user tiers
 *
 * Resource Types:
 * - image: AI image generation (Flux)
 * - text: AI text generation (Claude)
 * - docs_ai: AI document editing (BlockNote xl-ai)
 * - pdf_export: PDF document export
 * - gruen_o_mat: Public Gruen-O-Mat chat (IP-based)
 * - browser_agent: `website_erkunden` runs (a real browser, ~1 min each)
 * - bundestag_qa: `/api/bundestag/answer` (liest bis zu 12 Dokumente, viele Modellaufrufe)
 * - bundestag_plan: `/api/bundestag/plan` (ein Modellaufruf plus bis zu ~40 DIP-Anfragen)
 * - sharepic_mail: `/api/sharepic-mail` (ein Chromium-Renderauftrag plus eine Mail)
 *
 * User Tiers:
 * - anonymous: Unauthenticated users (session/IP-based)
 * - authenticated: Logged-in users
 * - premium: Future premium tier (not yet implemented)
 *
 * Time Windows:
 * - daily: Resets at midnight
 * - hourly: Resets every hour
 * - monthly: Resets on 1st of month
 */

interface ResourceLimit {
  limit: number;
  window: 'daily' | 'hourly' | 'monthly';
}

interface ResourceConfig extends Record<string, ResourceLimit> {
  anonymous: ResourceLimit;
  authenticated: ResourceLimit;
  premium: ResourceLimit;
}

interface DevelopmentConfig {
  enabled: boolean;
  multiplier: number;
}

export interface RateLimitConfig {
  resources: {
    image: ResourceConfig;
    text: ResourceConfig;
    docs_ai: ResourceConfig;
    pdf_export: ResourceConfig;
    gruen_o_mat: ResourceConfig;
    browser_agent: ResourceConfig;
    bundestag_qa: ResourceConfig;
    bundestag_plan: ResourceConfig;
    sharepic_mail: ResourceConfig;
    audio_enhance: ResourceConfig;
  };
  anonymousIdentifierStrategy: ('sessionID' | 'ip')[];
  enableAnalytics: boolean;
  redisKeyPrefix: string;
  allowOnRedisError: boolean;
  development: DevelopmentConfig;
}

import { env } from './env.js';

const rateLimitConfig: RateLimitConfig = {
  // Resource limit definitions
  resources: {
    // AI Image Generation (Flux)
    image: {
      anonymous: { limit: 0, window: 'daily' }, // Anonymous users can't generate images
      authenticated: { limit: 5, window: 'daily' }, // Logged-in users: 5 images per day
      premium: { limit: 50, window: 'daily' }, // Future premium tier: 50 images per day
    },

    // AI Text Generation (Claude)
    text: {
      anonymous: { limit: 5, window: 'daily' }, // Anonymous: 5 total generations per day
      authenticated: { limit: Infinity, window: 'daily' }, // Unlimited for logged-in users
      premium: { limit: Infinity, window: 'daily' }, // Unlimited for premium users
    },

    // AI Document Editing (BlockNote xl-ai)
    docs_ai: {
      anonymous: { limit: 0, window: 'daily' },
      authenticated: { limit: 50, window: 'daily' },
      premium: { limit: 200, window: 'daily' },
    },

    // PDF Export
    pdf_export: {
      anonymous: { limit: 2, window: 'daily' }, // Anonymous: 2 PDF exports per day
      authenticated: { limit: 20, window: 'daily' }, // Authenticated: 20 exports per day
      premium: { limit: 100, window: 'daily' }, // Premium: 100 exports per day
    },

    // Gruen-O-Mat public chat (IP-based, no auth required)
    gruen_o_mat: {
      anonymous: { limit: 20, window: 'daily' },
      authenticated: { limit: 50, window: 'daily' },
      premium: { limit: Infinity, window: 'daily' },
    },

    // Website-Erkundung im Chat: jeder Lauf hält einen Chromium bis zu 170 s
    // und viele Modellaufrufe — 10 pro Stunde und Person.
    browser_agent: {
      anonymous: { limit: 0, window: 'hourly' },
      authenticated: { limit: 10, window: 'hourly' },
      premium: { limit: 10, window: 'hourly' },
    },

    // Bundestag-Q&A: eine Antwort liest bis zu 12 Drucksachen mit mehreren
    // Modellaufrufen.
    bundestag_qa: {
      anonymous: { limit: 0, window: 'daily' },
      authenticated: { limit: 30, window: 'daily' },
      premium: { limit: 100, window: 'daily' },
    },

    // Der Plan liest kein Dokument, ruft aber das Planmodell und fächert über den
    // gemeinsamen, getakteten DIP-Client auf (~20–40 Anfragen): ohne Grenze
    // verstopft ein Skript die Warteschlange, hinter der der Chat wartet. Eigener
    // Schlüssel statt `bundestag_qa`, damit Planen die Antworten nicht aufzehrt.
    bundestag_plan: {
      anonymous: { limit: 0, window: 'daily' },
      authenticated: { limit: 120, window: 'daily' },
      premium: { limit: 300, window: 'daily' },
    },

    // „Per Mail senden“: jeder Versand belegt den einen Chromium des
    // Render-Dienstes (eine Warteschlange für alle) und schickt eine Mail mit
    // bis zu 15 MB Anhang über unser SMTP-Konto — 10 pro Stunde und Person.
    sharepic_mail: {
      anonymous: { limit: 0, window: 'hourly' },
      authenticated: { limit: 10, window: 'hourly' },
      premium: { limit: 10, window: 'hourly' },
    },
    // "Ton verbessern": every call is paid per second of audio at KugelAudio.
    audio_enhance: {
      anonymous: { limit: 0, window: 'daily' },
      authenticated: { limit: 20, window: 'daily' },
      premium: { limit: 20, window: 'daily' },
    },
  },

  // Identifier strategy for anonymous users (tried in order)
  // - sessionID: Express session ID (requires saveUninitialized: true)
  // - ip: Client IP address (from req.ip or x-forwarded-for)
  anonymousIdentifierStrategy: ['sessionID', 'ip'],

  // Global settings
  enableAnalytics: env.ENABLE_RATE_LIMIT_ANALYTICS, // Track usage for analytics
  redisKeyPrefix: 'rate_limit', // Prefix for all Redis keys

  // Error handling
  allowOnRedisError: true, // If true, allow requests when Redis is down (fail-open)

  // Development overrides
  development: {
    enabled: !env.DISABLE_RATE_LIMITS, // Can disable in dev with env var
    multiplier: 1, // Can multiply all limits by N in dev (e.g., 10x for testing)
  },
};

export default rateLimitConfig;
export type { ResourceLimit, ResourceConfig, DevelopmentConfig };
