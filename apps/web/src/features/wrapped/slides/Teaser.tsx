import { Display, Lead } from './parts';

/**
 * The transition before a reveal, in Spotify's manner: one centred line that
 * builds up what comes next, and a short aside under it. No figures.
 */
export function Teaser({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="wr-teaser">
      <Display>{title}</Display>
      <Lead>{lead}</Lead>
    </div>
  );
}
