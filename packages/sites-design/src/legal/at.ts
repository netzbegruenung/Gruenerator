// DRAFT: this text awaits legal sign-off (spec "Offen" point 2).
// `status` flips to 'approved' only with that sign-off.

import { datenschutzDe, instagramSection } from './de.js';
import { type LegalSection, type LegalTemplate } from './types.js';

export const impressumAt: LegalTemplate = {
  status: 'draft',
  title: 'Impressum',
  sections: [
    {
      heading: 'Angaben gemäß § 5 ECG',
      blocks: [{ kind: 'address', lines: 'full' }, { kind: 'contact' }],
    },
    {
      heading: 'Offenlegung gemäß § 25 MedienG',
      blocks: [
        { kind: 'text', text: 'Medieninhaber:' },
        { kind: 'address', lines: 'name-and-city' },
        { kind: 'pending', note: 'Grundlegende Richtung der Website (§ 25 Abs. 4 MedienG).' },
      ],
    },
  ],
};

export const datenschutzAt: LegalTemplate = {
  ...datenschutzDe,
  sections: datenschutzDe.sections.map((section): LegalSection => {
    if (section.heading === 'Eingebettete Inhalte von Instagram')
      return instagramSection(
        'Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, § 165 Abs. 3 TKG 2021).'
      );
    if (section.heading === 'Deine Rechte')
      return {
        ...section,
        blocks: [
          {
            kind: 'text',
            text: 'Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15 bis 21 DSGVO, Datenschutzgesetz). Eine Einwilligung kannst du jederzeit für die Zukunft widerrufen. Außerdem kannst du dich bei der Österreichischen Datenschutzbehörde beschweren, Barichgasse 40–42, 1030 Wien (Art. 77 DSGVO).',
          },
        ],
      };
    return section;
  }),
};
