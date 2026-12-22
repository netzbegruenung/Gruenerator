import {
  SITE_CHATBOT_ACCENTS,
  SITE_CHATBOT_LAUNCHER_LABEL_MAX,
  type SiteChatbotAccent,
  siteChatbotAccentSchema,
  type SiteChatbotAppearance,
} from '@gruenerator/contracts';
import { Input, Label, Switch } from '@gruenerator/ui';

const HINT = 'text-sm text-grey-600 dark:text-grey-400';
const LEGEND = 'mb-xs font-semibold text-foreground';
const RADIO = 'size-4 accent-primary-600';

/**
 * „Aussehen“: label and side of the floating button, greeting bubble, with a preview of the button;
 * the colour only for a standalone Chatbot (a Website's button and chat take the Website's colour).
 * The button sits on the Website's pages and, for any Chatbot, on pages using embed.js.
 */
export function ChatbotAppearanceFields({
  id,
  value,
  onChange,
  onSite,
  name,
  greeting,
}: {
  id: string;
  value: SiteChatbotAppearance;
  onChange: (next: SiteChatbotAppearance) => void;
  onSite: boolean;
  name: string;
  greeting: string;
}) {
  const set = <K extends keyof SiteChatbotAppearance>(field: K, next: SiteChatbotAppearance[K]) =>
    onChange({ ...value, [field]: next });
  const color = SITE_CHATBOT_ACCENTS[onSite ? 'tanne' : (value.accent ?? 'gruenerator')].color;
  const label = value.launcher_label.trim() || name;
  const left = value.launcher_side === 'left';

  return (
    <fieldset className="grid gap-sm">
      <legend className={LEGEND}>Aussehen</legend>

      {!onSite && (
        <fieldset className="grid gap-xs">
          <legend className="text-sm font-semibold text-foreground">Farbe</legend>
          <div className="flex flex-wrap gap-x-md gap-y-xs">
            <label className="flex min-h-11 items-center gap-xs">
              <input
                type="radio"
                name={`${id}-accent`}
                className={RADIO}
                checked={value.accent === null}
                onChange={() => set('accent', null)}
              />
              Grünerator
            </label>
            {siteChatbotAccentSchema.options
              .filter((accent) => accent !== 'gruenerator')
              .map((accent: SiteChatbotAccent) => (
                <label key={accent} className="flex min-h-11 items-center gap-xs">
                  <input
                    type="radio"
                    name={`${id}-accent`}
                    className={RADIO}
                    checked={value.accent === accent}
                    onChange={() => set('accent', accent)}
                  />
                  <span
                    aria-hidden="true"
                    className="size-4 rounded-full"
                    style={{ background: SITE_CHATBOT_ACCENTS[accent].color }}
                  />
                  {SITE_CHATBOT_ACCENTS[accent].label}
                </label>
              ))}
          </div>
        </fieldset>
      )}

      <div className="grid gap-xs">
        <Label htmlFor={`${id}-launcher-label`}>Beschriftung des Knopfs</Label>
        <Input
          id={`${id}-launcher-label`}
          aria-describedby={`${id}-launcher-label-hint`}
          maxLength={SITE_CHATBOT_LAUNCHER_LABEL_MAX}
          value={value.launcher_label}
          placeholder={name}
          onChange={(e) => set('launcher_label', e.target.value)}
        />
        <p id={`${id}-launcher-label-hint`} className={HINT}>
          Etwa „Frag mich“. Leer: der Name des Chatbots.
        </p>
      </div>

      <fieldset className="grid gap-xs">
        <legend className="text-sm font-semibold text-foreground">Knopf unten</legend>
        <div className="flex gap-md">
          {(['right', 'left'] as const).map((side) => (
            <label key={side} className="flex min-h-11 items-center gap-xs">
              <input
                type="radio"
                name={`${id}-side`}
                className={RADIO}
                checked={value.launcher_side === side}
                onChange={() => set('launcher_side', side)}
              />
              {side === 'right' ? 'rechts' : 'links'}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex items-center justify-between gap-sm">
        <Label htmlFor={`${id}-bubble`}>Begrüßung als Blase zeigen</Label>
        <Switch
          id={`${id}-bubble`}
          aria-describedby={`${id}-bubble-hint`}
          checked={value.launcher_bubble}
          onCheckedChange={(on) => set('launcher_bubble', on)}
        />
      </div>
      <p id={`${id}-bubble-hint`} className={`${HINT} -mt-xs`}>
        Nach ein paar Sekunden erscheint die Begrüßung neben dem Knopf. Wer sie schließt, sieht sie
        bis zum nächsten Besuch nicht mehr.
      </p>

      <figure className="m-0 grid gap-xxs">
        <div
          aria-hidden="true"
          className={`flex h-36 flex-col justify-end gap-xs rounded-lg border border-grey-200 bg-grey-50 p-sm dark:border-grey-700 dark:bg-grey-900 ${
            left ? 'items-start' : 'items-end'
          }`}
        >
          {value.launcher_bubble && (
            <span className="max-w-[14rem] rounded-xl bg-white px-sm py-xs text-sm text-grey-900 shadow">
              {greeting.trim() || 'Hallo! Frag mich, was du wissen willst.'}
            </span>
          )}
          <span
            className="rounded-full px-md py-xs text-sm font-bold text-white shadow ring-2 ring-white"
            style={{ background: color }}
          >
            {label}
          </span>
        </div>
        <figcaption className={HINT}>
          {onSite
            ? 'Vorschau des Knopfs; Knopf und Chat tragen die Farbe deiner Website.'
            : 'Vorschau des Knopfs'}
        </figcaption>
      </figure>
    </fieldset>
  );
}
