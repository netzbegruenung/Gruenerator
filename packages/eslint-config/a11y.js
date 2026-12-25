import a11yPlugin from 'eslint-plugin-jsx-a11y';

// Single source for the jsx-a11y setup. `react.js` (web, chat, ...) and the
// packages that do not run the full React rule set (`@gruenerator/ui`,
// `@gruenerator/shared`) all take it from here, so they cannot drift apart.

// Ohne dieses Mapping prüft jsx-a11y nur die nativen Tags. Unsere
// Bedienelemente kommen aber fast alle aus @gruenerator/ui, also muss der
// Regelsatz wissen, welches Element dahinter steckt.
export const jsxA11ySettings = {
  polymorphicPropName: 'as',
  components: {
    Button: 'button',
    IconButton: 'button',
    SubmitButton: 'button',
    Input: 'input',
    Textarea: 'textarea',
    Checkbox: 'input',
    Switch: 'input',
    Label: 'label',
    Link: 'a',
    NavLink: 'a',
    // Kein `Image: 'img'`: Eine <Image>-Komponente gibt es hier nicht,
    // der Name gehört dem lucide-Icon (drei Importe in chat und web).
    // Das Mapping hätte jedes dieser Icons als Bild ohne alt gemeldet.
  },
};

export const jsxA11yRules = {
  ...a11yPlugin.flatConfigs.recommended.rules,

  // --- Barrierefreiheit (WCAG 2.2 AA) -------------------------------
  // Zielstandard und Abarbeitungsplan: docs/barrierefreiheit-audit-plan.md
  //
  // Zwei Stufen: 'error' für alles, was heute schon sauber ist und nicht
  // zurückfallen darf; 'warn' für die Altlast, die Welle 3/4 abträgt. Ein
  // Bestand als 'error' würde nur dazu führen, dass jemand den Regelsatz
  // wieder herausnimmt.
  'jsx-a11y/alt-text': 'error',
  'jsx-a11y/anchor-has-content': 'error',
  'jsx-a11y/aria-props': 'error',
  'jsx-a11y/aria-proptypes': 'error',
  'jsx-a11y/aria-role': 'error',
  'jsx-a11y/aria-unsupported-elements': 'error',
  'jsx-a11y/heading-has-content': 'error',
  'jsx-a11y/html-has-lang': 'error',
  'jsx-a11y/no-redundant-roles': 'error',
  'jsx-a11y/role-has-required-aria-props': 'error',
  'jsx-a11y/role-supports-aria-props': 'error',
  'jsx-a11y/scope': 'error',

  // Abgetragen (Welle 3) und deshalb auf 'error': eine Regel, die nach dem
  // Aufräumen auf 'warn' stehen bleibt, schützt den erreichten Stand nicht.
  'jsx-a11y/click-events-have-key-events': 'error',
  'jsx-a11y/no-static-element-interactions': 'error',
  'jsx-a11y/no-noninteractive-element-interactions': 'error',
  'jsx-a11y/label-has-associated-control': 'error',
  // `specialLink: ['to']` ist zwingend, weil wir oben `Link → a` mappen:
  // ohne die Option prüft die Regel nur `href` und meldet JEDES korrekte
  // react-router-`<Link to>` als kaputten Anker. Alle 41 Fundstellen im
  // Repo waren genau das — Fehlalarme, kein einziger echter Defekt.
  'jsx-a11y/anchor-is-valid': ['error', { specialLink: ['to'] }],

  // WCAG 1.2.2: Eine Untertitelspur gibt es nur, wo ein Transkript vorliegt
  // (kein leerer Platzhalter). Wo keins existiert (dekorative Vorschau,
  // Nutzer-Upload), steht ein `eslint-disable-next-line` mit Grund, siehe #6269.
  'jsx-a11y/media-has-caption': 'error',

  // WCAG 3.2.1 (On Focus): Autofokus beim Laden einer Seite ist ein
  // unangekündigter Kontextwechsel. Erlaubt ist er nur, wenn das Feld auf
  // eine Nutzeraktion hin erscheint (Dialog, Popover, Inline-Bearbeitung).
  // Solche begründeten Ausnahmen tragen ein eigenes
  // `eslint-disable-next-line jsx-a11y/no-autofocus -- <Grund>`.
  'jsx-a11y/no-autofocus': ['error', { ignoreNonDOM: true }],
};

export const a11yPlugins = { 'jsx-a11y': a11yPlugin };

// Ready-made flat config for packages that do not extend `react.js`.
export default [
  {
    files: ['**/*.{jsx,tsx}'],
    plugins: a11yPlugins,
    settings: { 'jsx-a11y': jsxA11ySettings },
    rules: jsxA11yRules,
  },
];
