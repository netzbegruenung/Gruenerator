/** Adressen aus dem Einladen-Feld: getrennt durch Komma, Semikolon oder Leerraum, jede einmal. */
export function parseInviteEmails(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[\s,;]+/)
        .filter(Boolean)
    ),
  ];
}
