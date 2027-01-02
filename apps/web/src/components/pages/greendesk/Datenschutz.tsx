import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';

import DraftPage from './DraftPage';

const Datenschutz = () => (
  <DraftPage title="Datenschutz">
    <h2>Verantwortliche Stelle</h2>
    <p>Wird noch ergänzt.</p>
    <h2>Welche Daten Greendesk verarbeitet</h2>
    <p>
      Deine Kontodaten aus der Anmeldung sowie die Inhalte, die du in Chats, Dokumenten, Projekten
      und Notebooks anlegst oder hochlädst. Für Antworten werden Eingaben an KI-Dienstleister
      übermittelt.
    </p>
    <h2>{SCHEDULE_POLL_COPY.plural}</h2>
    <p>
      Wer mit Konto antwortet, erscheint mit dem Profilnamen; alle, die die Umfrage mit einem Konto
      öffnen, sehen, wer wann kann. Gäste geben einen Namen an, wenn die Umfrage Antworten ohne
      Konto erlaubt. Damit sie ihre Antwort später ändern können, setzt Greendesk nach dem Antworten
      ein technisch notwendiges Cookie. Eine Umfrage wird samt allen Antworten 90 Tage nach dem
      letzten vorgeschlagenen Termin endgültig gelöscht.
    </p>
    <h2>Dienstleister, Speicherdauer und deine Rechte</h2>
    <p>Die vollständige Erklärung wird vor der Öffnung ergänzt.</p>
  </DraftPage>
);

export default Datenschutz;
