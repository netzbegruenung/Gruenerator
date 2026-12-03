import { useParams, useSearchParams } from 'react-router-dom';

import { useLvWrapped } from './hooks/useLvWrapped';
import { useWrapped } from './hooks/useWrapped';
import { LvStory } from './stories/LvStoryView';
import { StoryMessage, StoryShell } from './StoryShell';

/** `/wrapped/:lvId`: the story of one Landesverband. */
export default function LvWrappedPage() {
  const { lvId = '' } = useParams();
  const [params] = useSearchParams();
  const preview = params.get('preview') === '1';
  const lv = useLvWrapped(lvId, preview);
  const index = useWrapped(preview);

  if (lv.isPending) return <StoryMessage title="Wrapped lädt …" />;
  if (lv.isError) {
    return (
      <StoryMessage title="Das hat nicht geklappt">
        Wrapped konnte nicht geladen werden. Versuch es später noch einmal.
      </StoryMessage>
    );
  }
  if (!lv.data) {
    return (
      <StoryMessage title="Wrapped 2026 ist noch in Arbeit">
        Diese Geschichte ist noch nicht fertig.
      </StoryMessage>
    );
  }
  return (
    <StoryShell>
      <LvStory data={{ lv: lv.data, stories: index.data?.stories ?? [] }} />
    </StoryShell>
  );
}
