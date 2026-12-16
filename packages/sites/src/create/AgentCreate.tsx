import { SITE_CHOICE_EVENT, type SiteChoiceEventDetail } from '@gruenerator/contracts';
import { useMemo, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth, useSitesPaths } from '../SitesContext';

import { CreateLayout } from './CreateLayout';
import { CreatePhone, PauseButton, prefersReducedMotion, useCreatorSketch } from './CreatePhone';

/**
 * Ja/Nein under the phone on wide screens (narrow ones get them above the composer): a tap
 * answers the question in the chat, as if typed.
 */
function YesNo() {
  const answer = (text: string) => {
    const detail: SiteChoiceEventDetail = { text };
    window.dispatchEvent(new CustomEvent(SITE_CHOICE_EVENT, { detail }));
  };
  const button =
    'cursor-pointer rounded-full border-0 px-6 py-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
  return (
    <div className="site-create__in hidden gap-3 lg:flex">
      <button
        type="button"
        className={`${button} bg-primary-600 text-white hover:bg-primary-600/90`}
        onClick={() => answer('Ja')}
      >
        Ja
      </button>
      <button
        type="button"
        className={`${button} bg-background text-foreground hover:bg-primary/5`}
        onClick={() => answer('Nein')}
      >
        Nein
      </button>
    </div>
  );
}

/**
 * The creator with the app's own chat (handed in as `CreatePanel`): the model leads the
 * conversation, draws what it learns on the phone and creates the Website; the phone then
 * shows it, and the chat steps aside.
 */
export function AgentCreate({
  Panel,
  publicOrigin,
}: {
  Panel: ComponentType;
  publicOrigin: string | null;
}) {
  const navigate = useNavigate();
  const paths = useSitesPaths();
  const { user } = useAuth();
  const firstName = user?.display_name?.trim().split(/\s+/)[0] ?? null;
  const sketch = useCreatorSketch();
  const [shown, setShown] = useState(false);
  const [paused, setPaused] = useState(prefersReducedMotion);

  const markShown = useMemo(() => () => setShown(true), []);

  return (
    <CreateLayout
      conversation={
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Panel />
        </div>
      }
      page={
        <CreatePhone
          sketch={sketch}
          firstName={firstName}
          publicOrigin={publicOrigin}
          paused={paused}
          onLoaded={markShown}
        />
      }
      done={shown}
      talking={sketch.sketched}
      below={
        sketch.created ? null : !sketch.sketched ? (
          <PauseButton paused={paused} onToggle={() => setPaused((p) => !p)} />
        ) : sketch.question ? (
          <YesNo key={sketch.question} />
        ) : null
      }
      onOpenEditor={() => {
        if (sketch.created) void navigate(paths.site(sketch.created), { replace: true });
      }}
    />
  );
}
