/**
 * The print products a link can narrow the catalogue's print category to
 * (`/vorlagen?cat=print&druck=<id>`), each with the formats that belong to it.
 */
export const PRINT_PRODUCTS = [
  { id: 'visitenkarte', label: 'Visitenkarte', formats: /^print-visitenkarte-/ },
  { id: 'plakat', label: 'Plakat', formats: /^print-(a0|a1|a2|a3|a4|grossflaeche|citylight)/ },
  { id: 'flyer', label: 'Flyer', formats: /^print-(flyer|a5|a6)/ },
] as const;

export type PrintProductId = (typeof PRINT_PRODUCTS)[number]['id'];
