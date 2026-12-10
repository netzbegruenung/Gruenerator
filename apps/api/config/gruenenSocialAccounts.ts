/**
 * Social media account roster beyond the per-Landesverband DE accounts.
 *
 * Federal (Bundesverband DE + AT), Fraktion, Jugend, the two federal party
 * chairs + Bundestag Fraktionsvorsitzende (persons), and the Austrian
 * Landesorganisationen. The German Landesverbände live in
 * `landesverbaendeSocialAccounts.ts`; `SocialMediaExamplesScraper.ts` iterates
 * both rosters.
 *
 * **`verifiedSource` is required** and must be an https URL where the handle
 * is linked by the account owner (party / faction / person website). Handles
 * that could not be traced to such a source do NOT go in here.
 *
 * Austrian Landesorganisationen carry no `lv`: there is no established AT code
 * scheme for the `landesverband` payload, and DE LV filters must not pick them up.
 *
 * Verified 2026-12-08 against the linked pages.
 */

export type GruenenAccountKind =
  'bundesverband' | 'fraktion' | 'landesverband' | 'person' | 'jugend';

export interface GruenenSocialAccount {
  /** Account handle WITHOUT leading @. */
  handle: string;
  platform: 'instagram' | 'facebook';
  country: 'DE' | 'AT';
  kind: GruenenAccountKind;
  /** Human-readable account name, e.g. for "vor einem Jahr hat <label> gepostet". */
  label: string;
  /** Landesverband short code (same scheme as the LV roster); absent for non-LV accounts. */
  lv?: string;
  /** https URL where this handle was found linked by its owner. */
  verifiedSource: string;
}

export const GRUENEN_SOCIAL_ACCOUNTS: readonly GruenenSocialAccount[] = [
  {
    handle: 'die_gruenen',
    platform: 'instagram',
    country: 'DE',
    kind: 'bundesverband',
    label: 'Bündnis 90/Die Grünen (Bundesverband)',
    verifiedSource: 'https://www.gruene.de/leute/unser-bundesvorstand',
  },
  {
    handle: 'B90DieGruenen',
    platform: 'facebook',
    country: 'DE',
    kind: 'bundesverband',
    label: 'Bündnis 90/Die Grünen (Bundesverband)',
    verifiedSource: 'https://www.gruene.de/leute/unser-bundesvorstand',
  },
  {
    handle: 'diegruenen',
    platform: 'instagram',
    country: 'AT',
    kind: 'bundesverband',
    label: 'Die Grünen Österreich (Bundespartei)',
    verifiedSource: 'https://gruene.at/impressum-social-media/',
  },
  {
    handle: 'diegruenen',
    platform: 'facebook',
    country: 'AT',
    kind: 'bundesverband',
    label: 'Die Grünen Österreich (Bundespartei)',
    verifiedSource: 'https://gruene.at/impressum-social-media/',
  },
  {
    handle: 'gruenebundestag',
    platform: 'instagram',
    country: 'DE',
    kind: 'fraktion',
    label: 'Bundestagsfraktion Bündnis 90/Die Grünen',
    verifiedSource: 'https://www.gruene-bundestag.de',
  },
  {
    handle: 'Gruene.im.Bundestag',
    platform: 'facebook',
    country: 'DE',
    kind: 'fraktion',
    label: 'Bundestagsfraktion Bündnis 90/Die Grünen',
    verifiedSource: 'https://www.gruene-bundestag.de',
  },
  {
    handle: 'gruene_jugend',
    platform: 'instagram',
    country: 'DE',
    kind: 'jugend',
    label: 'Grüne Jugend',
    verifiedSource: 'https://gruene-jugend.de',
  },
  {
    handle: 'franziska.brantner',
    platform: 'instagram',
    country: 'DE',
    kind: 'person',
    label: 'Franziska Brantner (Bundesvorsitzende)',
    verifiedSource: 'https://www.gruene.de/leute/franziska-brantner',
  },
  {
    handle: 'fbanaszak',
    platform: 'instagram',
    country: 'DE',
    kind: 'person',
    label: 'Felix Banaszak (Bundesvorsitzender)',
    verifiedSource: 'https://www.gruene.de/leute/felix-banaszak',
  },
  {
    handle: 'katharina.droege',
    platform: 'instagram',
    country: 'DE',
    kind: 'person',
    label: 'Katharina Dröge (Fraktionsvorsitzende)',
    verifiedSource: 'https://katharina-droege.de',
  },
  {
    handle: 'KatharinaDroegeMdB',
    platform: 'facebook',
    country: 'DE',
    kind: 'person',
    label: 'Katharina Dröge (Fraktionsvorsitzende)',
    verifiedSource: 'https://katharina-droege.de',
  },
  {
    handle: 'britta.hasselmann',
    platform: 'instagram',
    country: 'DE',
    kind: 'person',
    label: 'Britta Haßelmann (Fraktionsvorsitzende)',
    verifiedSource: 'https://www.britta-hasselmann.de',
  },
  {
    handle: 'britta.hasselmann',
    platform: 'facebook',
    country: 'DE',
    kind: 'person',
    label: 'Britta Haßelmann (Fraktionsvorsitzende)',
    verifiedSource: 'https://www.britta-hasselmann.de',
  },
  {
    handle: 'lgewessler',
    platform: 'instagram',
    country: 'AT',
    kind: 'person',
    label: 'Leonore Gewessler (Bundessprecherin, Klubobfrau)',
    verifiedSource: 'https://gruene.at/organisation/parlament/leonore-gewessler/',
  },
  {
    handle: 'Gewessler',
    platform: 'facebook',
    country: 'AT',
    kind: 'person',
    label: 'Leonore Gewessler (Bundessprecherin, Klubobfrau)',
    verifiedSource: 'https://gruene.at/organisation/parlament/leonore-gewessler/',
  },
  {
    handle: 'diegruenenwien',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Wien',
    verifiedSource: 'https://wien.gruene.at',
  },
  {
    handle: 'diegruenenwien',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Wien',
    verifiedSource: 'https://wien.gruene.at',
  },
  {
    handle: 'diegruenensteiermark',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Steiermark',
    verifiedSource: 'https://stmk.gruene.at',
  },
  {
    handle: 'diegruenensteiermark',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Steiermark',
    verifiedSource: 'https://stmk.gruene.at',
  },
  {
    handle: 'grueneooe',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Oberösterreich',
    verifiedSource: 'https://ooe.gruene.at',
  },
  {
    handle: 'grueneooe',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Oberösterreich',
    verifiedSource: 'https://ooe.gruene.at',
  },
  {
    handle: 'diegruenenniederoesterreich',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Niederösterreich',
    verifiedSource: 'https://noe.gruene.at',
  },
  {
    handle: 'gruenenoe',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Niederösterreich',
    verifiedSource: 'https://noe.gruene.at',
  },
  {
    handle: 'gruene_tirol',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Tirol',
    verifiedSource: 'https://tirol.gruene.at/kontakt',
  },
  {
    handle: 'DieGruenenTirol',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Tirol',
    verifiedSource: 'https://tirol.gruene.at/kontakt',
  },
  {
    handle: 'diegruenensalzburg',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Salzburg',
    verifiedSource: 'https://salzburg.gruene.at',
  },
  {
    handle: 'GRUENEsalzburg',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Salzburg',
    verifiedSource: 'https://salzburg.gruene.at',
  },
  {
    handle: 'gruenevbg',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Vorarlberg',
    verifiedSource: 'https://vorarlberg.gruene.at/kontakt',
  },
  {
    handle: 'GrueneVorarlberg',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Vorarlberg',
    verifiedSource: 'https://vorarlberg.gruene.at/kontakt',
  },
  {
    handle: 'diegruenenkaernten',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Kärnten',
    verifiedSource: 'https://kaernten.gruene.at/kontakt',
  },
  {
    handle: 'gruenekaernten',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Kärnten',
    verifiedSource: 'https://kaernten.gruene.at/kontakt',
  },
  {
    handle: 'diegruenenburgenland',
    platform: 'instagram',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Burgenland',
    verifiedSource: 'https://burgenland.gruene.at/kontakt',
  },
  {
    handle: 'GrueneBurgenland',
    platform: 'facebook',
    country: 'AT',
    kind: 'landesverband',
    label: 'Die Grünen Burgenland',
    verifiedSource: 'https://burgenland.gruene.at/kontakt',
  },
];
