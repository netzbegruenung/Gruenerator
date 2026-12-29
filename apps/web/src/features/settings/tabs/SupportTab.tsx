import { canRequestFeedback, requestFeedback } from '@gruenerator/ui';

import { SettingsRowLayout } from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';
import { useSettingsDialogStore } from '../settingsDialogStore';

import { CURRENT_PRODUCT, IS_GRUENERATOR } from '@/config/product';

// The settings dialog is modal; the support panel beside it would be inert.
const openSupportChat = () => {
  useSettingsDialogStore.getState().close();
  requestFeedback();
};

const LINK_CLASS = 'text-sm font-medium text-primary-600 hover:underline dark:text-primary-400';

const SupportTab = () => (
  <SettingsSection
    title="Hilfe bekommen"
    description={`Fragen ${IS_GRUENERATOR ? 'zum Grünerator' : `zu ${CURRENT_PRODUCT.name}`} oder Unterstützung nötig? Diese Wege stehen dir offen.`}
  >
    {canRequestFeedback() && (
      <SettingsRowLayout
        id="support.chat"
        title="Support"
        description={`Schreib uns direkt hier${IS_GRUENERATOR ? ' im Grünerator' : ''}, ein Anliegen je Problem. Ein Mensch aus dem Team antwortet darin, du bekommst dazu eine Benachrichtigung.`}
      >
        <button type="button" onClick={openSupportChat} className={LINK_CLASS}>
          → Support öffnen
        </button>
      </SettingsRowLayout>
    )}

    {IS_GRUENERATOR && (
      <>
        <SettingsRowLayout
          id="support.kontakt"
          title="Chat Begrünung"
          description="Der schnellste Weg: unser Support-Kanal im Chat Begrünung — Fragen stellen, Probleme melden, mit anderen Nutzer*innen austauschen."
        >
          <a
            href="https://chatbegruenung.de/channel/Gruenerator"
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLASS}
          >
            → Zum Grünerator Support-Kanal
          </a>
        </SettingsRowLayout>

        <SettingsRowLayout
          title="E-Mail (Österreich)"
          description="Nutzer*innen aus Österreich können sich direkt per E-Mail an uns wenden:"
        >
          <a href="mailto:info@moritz-waechter.de" className={LINK_CLASS}>
            info@moritz-waechter.de
          </a>
        </SettingsRowLayout>
      </>
    )}
  </SettingsSection>
);

export default SupportTab;
