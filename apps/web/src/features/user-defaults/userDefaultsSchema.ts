import { type SelectedModel, type UserRole } from '@gruenerator/chat';
import { type ReasoningPreference, type RoleRef } from '@gruenerator/contracts';
import { type SharepicModelId, type TierWithVariants } from '@gruenerator/shared/models';

export interface UserDefaultsRegistry {
  profile: {
    roles: UserRole[];
    /**
     * Set once the user has been through — or skipped — the Onboarding area.
     * Kontoweit statt gerätelokal: die Einrichtung fragt nach Rolle, Friend und
     * Hintergrund, und alle drei gelten auf allen Geräten. Ein localStorage-Flag
     * hätte dieselbe Person am zweiten Rechner erneut begrüßt.
     */
    onboardingCompleted: boolean;
    /**
     * Die Rolle, mit der neue Chats starten — `null` heißt „Ohne Rolle".
     * Kontoweit aus demselben Grund wie `onboardingCompleted`: die Rolle ist
     * eine Eigenschaft der Person, nicht des Browsers. Der Composer schreibt
     * sie bei jeder Wahl (siehe `ChatConfig.persistActiveRole`).
     */
    activeRole: RoleRef | null;
  };
  chat: {
    /**
     * Das Modell, mit dem der Wähler startet (Einstellungen → KI-Modelle).
     * `null` oder fehlend heißt Ausgewogen. Kontoweit wie die Rolle.
     */
    defaultModel: SelectedModel | null;
    /**
     * Welches Modell eine Stufe fährt (Einstellungen → KI-Modelle): Stufe →
     * Varianten-Id aus `TIER_VARIANTS`. Fehlt ein Eintrag, gilt der Primär
     * der Route. Gelesen wird serverseitig (`applyTierModelChoice`).
     */
    tierModels: Partial<Record<TierWithVariants, string>>;
    /**
     * Ob ein Modell nachdenkt (Einstellungen → KI-Modelle), je Modell:
     * `<stufe>:<variante>` bzw. die Stufe ohne Varianten → Einstellung.
     * Fehlend heißt `auto`. Gelesen wird serverseitig (`reasoningPreferenceOf`).
     */
    reasoning: Partial<Record<string, ReasoningPreference>>;
  };
  sharepic: {
    /**
     * Welches Modell Sharepics entwirft (Einstellungen → KI-Modelle). Fehlend
     * heißt Voreinstellung. Gelesen wird serverseitig (`sharepicModelOf`).
     */
    model: SharepicModelId;
  };
  notifications: Record<string, boolean>;
  boards: Record<string, boolean>;
  popups: Record<string, boolean>;
  monitor: Record<string, boolean>;
  canvasEditor: {
    /**
     * „Zuletzt verwendet“ im Farbpanel des Editors, neueste zuerst, höchstens 8.
     * Kontoweit, damit dieselben Farben am Handy und am Rechner bereitstehen.
     */
    recentColors: string[];
  };
}

export type UserDefaultsGenerator = keyof UserDefaultsRegistry;

export type UserDefaultsKey<G extends UserDefaultsGenerator> = keyof UserDefaultsRegistry[G] &
  string;

export type UserDefaultsValue<
  G extends UserDefaultsGenerator,
  K extends UserDefaultsKey<G>,
> = UserDefaultsRegistry[G][K];

export type UserDefaultsBlob = {
  [G in UserDefaultsGenerator]?: Partial<UserDefaultsRegistry[G]>;
};
