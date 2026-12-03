import { useSearchParams } from 'react-router-dom';

import { useWrapped } from './hooks/useWrapped';
import { useWrappedMe } from './hooks/useWrappedMe';
import { GeneralStory } from './stories/GeneralStoryView';
import { StoryMessage, StoryShell } from './StoryShell';

/** `/wrapped`: the platform story plus the personal chapter. */
export default function WrappedPage() {
  const [params] = useSearchParams();
  const preview = params.get('preview') === '1';
  const index = useWrapped(preview);
  const me = useWrappedMe();

  if (index.isPending || me.isPending) return <StoryMessage title="Wrapped lädt …" />;
  if (index.isError) {
    return (
      <StoryMessage title="Das hat nicht geklappt">
        Wrapped konnte nicht geladen werden. Versuch es später noch einmal.
      </StoryMessage>
    );
  }
  if (!index.data.platform) {
    return (
      <StoryMessage title="Wrapped 2026 ist noch in Arbeit">Schau bald wieder vorbei.</StoryMessage>
    );
  }
  return (
    <StoryShell>
      <GeneralStory
        data={{ index: index.data, platform: index.data.platform, me: me.data ?? null }}
      />
    </StoryShell>
  );
}
