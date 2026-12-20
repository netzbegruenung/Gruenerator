import { TIER_ROUTES } from './routes.js';

export type TextProvider = 'mistral' | 'litellm' | 'melious' | 'greenpt' | 'cortecs' | 'hetzner';
export type ImageBackend = 'hosted' | 'melious';

export type Provider = TextProvider;

/**
 * Die auswählbaren Text-Lanes.
 *
 * Benannte Größen statt Vendormodellen — dieselben Kennungen, die der
 * OpenAI-kompatible Endpunkt (`GATEWAY_LANES` in
 * `apps/api/services/ai/modelGateway.ts`) den Erweiterungen anbietet, damit
 * Web, Mobile und die Add-ins dieselbe Auswahl zeigen. Der Name ist geteilt,
 * das Backend dahinter nicht: hier hängt die Lane an `AVAILABLE_MODELS` im
 * Chat-Stack (Verdigado-Overflow, Fallback-Ketten, Reasoning), dort an der
 * Gateway-Konfiguration. Genau dafür ist ein Lane-Name da — er lässt sich je
 * Oberfläche umhängen, ein Vendormodell im Bundle nicht.
 */
export type TextModelId =
  | 'gruenerator-small'
  | 'gruenerator-medium'
  | 'gruenerator-speed'
  | 'gruenerator-ultra'
  | 'gruenerator-panda'
  | 'gruenerator-test'
  | 'greenpt';

/**
 * Die Vendor-IDs, unter denen dieselben Lanes vorher liefen.
 *
 * F0: sie stehen in gespeicherten Modell-Einstellungen
 * (`profiles.user_defaults.models`) und in bereits ausgelieferten
 * Mobile-Bundles. Sie werden deshalb tolerant weitergelesen
 * (`resolveTextModelId`), aber nicht mehr angeboten.
 */
export type LegacyTextModelId = 'mistral-medium-3.5' | 'litellm' | 'gemma-litellm';

export type ImageModelId = 'flux-klein' | 'flux-pro' | 'flux-max' | 'regolo-image';

export type ModelId = TextModelId | ImageModelId;

export type ModelRegion = 'eu' | 'us' | 'self-hosted';

export type ModelIcon = 'sparkles' | 'server' | 'zap' | 'brain';

interface BaseModelOption {
  name: string;
  /** Compact label for narrow screens (no emoji, no version suffix). */
  shortName?: string;
  description: string;
  icon: ModelIcon;
  region: ModelRegion;
}

export interface TextModelOption extends BaseModelOption {
  modality: 'text';
  id: TextModelId;
  provider: TextProvider;
  model: string;
  offByDefault?: boolean;
}

export type ImageFamilyId = 'flux' | 'melious';

/** Pixel-area tiers of BFL's `/v1/flux-3-image` (`resolution` field). */
export type Flux3Resolution = '768sq' | '1k' | '1.5k' | '2k' | '4k';

export interface ImageModelOption extends BaseModelOption {
  modality: 'image';
  id: ImageModelId;
  family: ImageFamilyId;
  backend: ImageBackend;
  modelPath?: string;
  /** Only for `modelPath: FLUX3_MODEL_PATH` — Pro and Max share the route and differ here. */
  resolution?: Flux3Resolution;
  costMultiplier: number;
  /** Max reference images per edit (FLUX.2 multi-reference). Absent = 1. */
  maxReferenceImages?: number;
  /**
   * Whether generation honors free width/height (format presets, custom px).
   * Absent = false: the backend snaps to the sizes the provider supports
   * when the selected provider only exposes fixed dimensions.
   */
  supportsCustomDimensions?: boolean;
}

export interface ImageFamilyOption {
  id: ImageFamilyId;
  name: string;
  description: string;
  region: ModelRegion;
}

export type ModelOption = TextModelOption | ImageModelOption;

export const FLUX3_MODEL_PATH = '/v1/flux-3-image';

export const MODEL_OPTIONS: ModelOption[] = [
  {
    modality: 'text',
    id: 'gruenerator-small',
    name: 'Supergrün',
    description: 'Spart Strom',
    // Seit 07.11.2026 Gemma 4 31B über Melious `:eco` (berget/SE), vorher
    // `mistral-small-3.2` auf Cortecs, bis 29.08.2026 gpt-oss 120B (#3064).
    // Begründung und Messung: `SMALL_ANSWER_LANE` in apps/api.
    model: TIER_ROUTES['gruenerator-small'].model,
    provider: TIER_ROUTES['gruenerator-small'].provider,
    icon: 'zap',
    region: 'self-hosted',
  },
  {
    modality: 'text',
    id: 'gruenerator-medium',
    name: 'Mittel',
    description: 'Ausgewogen, für den Alltag',
    // Modell und Anbieter kommen aus der Route. Bis 19.12.2026 stand hier
    // Cortecs `gemma-4-31b-it`, die API fuhr „Mittel" aber schon auf Melious
    // `:balanced`; der alte Wert steht in `formerModels` (gespeicherte Agents).
    model: TIER_ROUTES['gruenerator-medium'].model,
    provider: TIER_ROUTES['gruenerator-medium'].provider,
    icon: 'server',
    region: 'self-hosted',
  },
  {
    modality: 'text',
    id: 'gruenerator-ultra',
    name: 'Ultra',
    description: 'Denkt gründlich',
    // Seit 18.12.2026 Mistral 5 Flash, vorher Mistral Large 4.
    model: TIER_ROUTES['gruenerator-ultra'].model,
    provider: TIER_ROUTES['gruenerator-ultra'].provider,
    icon: 'sparkles',
    region: 'eu',
  },
  {
    modality: 'text',
    id: 'gruenerator-speed',
    name: 'Speed',
    description: 'Antwortet sofort',
    model: TIER_ROUTES['gruenerator-speed'].model,
    provider: TIER_ROUTES['gruenerator-speed'].provider,
    icon: 'zap',
    region: 'eu',
  },
  {
    modality: 'text',
    id: 'gruenerator-panda',
    name: 'Panda',
    description: 'Für sehr anspruchsvolle Aufgaben',
    // DeepSeek — die einzige Lane, die die China-Sperre in
    // apps/api/services/ai/textModelPolicy.ts ausnimmt. Sichtbar nur für
    // Accounts, die ein Admin nach der Schulung freigeschaltet hat (auf der
    // Instanz `bgst` standardmäßig); `offByDefault` hält sie aus dem
    // Agent-Editor und aus den Standard-Präferenzen.
    model: TIER_ROUTES['gruenerator-panda'].model,
    provider: TIER_ROUTES['gruenerator-panda'].provider,
    icon: 'brain',
    region: 'eu',
    offByDefault: true,
  },
  {
    modality: 'text',
    id: 'gruenerator-test',
    name: 'Test',
    description: 'Testroute für neue Modelle',
    // Zum Ausprobieren neuer Modelle im echten Chat, sichtbar nur für
    // Instanz-Admins und den Dev-Bypass (apps/api/services/user/testLaneEntitlement.ts).
    // Seit 19.12.2026 Bienenelfe 1 (Aleph Alpha) bei Hetzner. Das Modell
    // dahinter wechselt mit dem Test; die Kennung bleibt.
    model: TIER_ROUTES['gruenerator-test'].model,
    provider: TIER_ROUTES['gruenerator-test'].provider,
    icon: 'server',
    region: 'eu',
    offByDefault: true,
  },
  {
    modality: 'text',
    id: 'greenpt',
    name: 'GreenPT',
    description: 'Klimaneutral, EU-gehostet',
    model: 'mistral-medium-3.5-128b',
    provider: 'greenpt',
    icon: 'server',
    region: 'eu',
    // Lane is wired up end-to-end but not switched on for users yet.
    offByDefault: true,
  },
  {
    modality: 'image',
    // F1: the ids `flux-pro`/`flux-max` stay; since 10/2026 both are FLUX 3.
    id: 'flux-pro',
    family: 'flux',
    name: '⭐ FLUX 3',
    description: 'Ausgewogener Standard (1 Bild)',
    backend: 'hosted',
    modelPath: FLUX3_MODEL_PATH,
    resolution: '1k',
    costMultiplier: 1,
    maxReferenceImages: 10,
    icon: 'sparkles',
    region: 'eu',
  },
  {
    modality: 'image',
    id: 'flux-klein',
    family: 'flux',
    name: '⭐ Flux Klein',
    description: 'Schnell & günstig (½ Bild)',
    backend: 'hosted',
    modelPath: '/v1/flux-2-klein-9b',
    costMultiplier: 0.5,
    maxReferenceImages: 4,
    supportsCustomDimensions: true,
    icon: 'zap',
    region: 'eu',
  },
  {
    modality: 'image',
    id: 'flux-max',
    family: 'flux',
    name: '⭐ FLUX 3 (2K)',
    description: 'Höchste Auflösung (2 Bilder)',
    backend: 'hosted',
    modelPath: FLUX3_MODEL_PATH,
    resolution: '2k',
    costMultiplier: 2,
    maxReferenceImages: 10,
    icon: 'brain',
    region: 'eu',
  },
  {
    modality: 'image',
    // F0: the historic `regolo-image` preference stays readable (Regolo removed
    // 2026-09-30). The ID resolves to Melious.
    id: 'regolo-image',
    family: 'melious',
    name: '🌿 FLUX.2 [klein]',
    description: 'Melious-Fallback für Bilder',
    backend: 'melious',
    costMultiplier: 1,
    icon: 'server',
    region: 'eu',
  },
];

export const IMAGE_FAMILIES: ImageFamilyOption[] = [
  { id: 'flux', name: '⭐ Flux', description: 'Black Forest Labs (EU)', region: 'eu' },
  {
    id: 'melious',
    name: '🌿 Melious',
    description: 'FLUX.2 [klein], europäisch geroutet',
    region: 'eu',
  },
];

export const DEFAULT_FLUX_MODEL_ID: ImageModelId = 'flux-pro';
export const FLUX_VARIANT_ORDER: ImageModelId[] = ['flux-klein', 'flux-pro', 'flux-max'];

export function getImageFamily(id: ImageModelId): ImageFamilyId {
  return IMAGE_MODEL_BY_ID[id].family;
}

export function getDefaultModelForFamily(family: ImageFamilyId): ImageModelId {
  if (family === 'melious') return 'regolo-image';
  return DEFAULT_FLUX_MODEL_ID;
}

export const TEXT_MODELS: TextModelOption[] = MODEL_OPTIONS.filter(
  (m): m is TextModelOption => m.modality === 'text'
);

export const IMAGE_MODELS: ImageModelOption[] = MODEL_OPTIONS.filter(
  (m): m is ImageModelOption => m.modality === 'image'
);

export const MODEL_BY_ID: Record<ModelId, ModelOption> = MODEL_OPTIONS.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<ModelId, ModelOption>
);

export const TEXT_MODEL_BY_ID: Record<TextModelId, TextModelOption> = TEXT_MODELS.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<TextModelId, TextModelOption>
);

export const IMAGE_MODEL_BY_ID: Record<ImageModelId, ImageModelOption> = IMAGE_MODELS.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<ImageModelId, ImageModelOption>
);

export const ALL_MODEL_IDS: ModelId[] = MODEL_OPTIONS.map((m) => m.id);
export const TEXT_MODEL_IDS: TextModelId[] = TEXT_MODELS.map((m) => m.id);
export const IMAGE_MODEL_IDS: ImageModelId[] = IMAGE_MODELS.map((m) => m.id);

export const DEFAULT_IMAGE_MODEL_ID: ImageModelId = 'flux-pro';

export function isModelEnabledByDefault(id: TextModelId): boolean {
  return !TEXT_MODEL_BY_ID[id]?.offByDefault;
}

/**
 * Wohin eine abgelegte Vendor-ID heute zeigt: die Lane derselben Stufe.
 * `mistral-medium-3.5` war die Ultra-Stufe und folgt ihr seit 06.10.2026 auf
 * Mistral Large 4; im Chat-Stack löst `AVAILABLE_MODELS` die alte ID weiter
 * auf Medium 3.5 auf (persistierte Threads).
 */
export const LEGACY_TEXT_MODEL_ALIASES: Readonly<Record<LegacyTextModelId, TextModelId>> = {
  litellm: 'gruenerator-small',
  'gemma-litellm': 'gruenerator-medium',
  'mistral-medium-3.5': 'gruenerator-ultra',
};

/**
 * Eine beliebige gespeicherte Modell-Kennung auf eine aktuelle Lane bringen.
 * `null` für alles Unbekannte, damit ein Aufrufer den Unterschied zwischen
 * „veraltet" und „gibt es nicht" sieht.
 */
export function resolveTextModelId(raw: string): TextModelId | null {
  if (Object.prototype.hasOwnProperty.call(TEXT_MODEL_BY_ID, raw)) return raw as TextModelId;
  return LEGACY_TEXT_MODEL_ALIASES[raw as LegacyTextModelId] ?? null;
}

export const REGION_LABELS: Record<ModelRegion, string> = {
  'self-hosted': 'Klimaneutral',
  eu: 'EU',
  us: 'USA',
};

export const REGION_ORDER: ModelRegion[] = ['self-hosted', 'eu', 'us'];
