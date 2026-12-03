import { type LandesverbandId } from '@gruenerator/contracts';
import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { ENTER } from '../engine/motion';

import { Photo, photoCredit } from './Match';
import { Display, Eyebrow, Lead } from './parts';

export interface OutroLink {
  to: string;
  label: string;
}

const BUNDESTAG_WRAPPED = 'https://bundestag-wrapped.de';

/**
 * The last slide: where to go next. Other Landesverband stories as a row of
 * photo tiles (the Marktplatz photos), then the remaining links and
 * Bundestag Wrapped, the project this one grew out of.
 */
export function Outro({
  title,
  lead,
  links,
  stories = [],
  hero = null,
  heroPhotos = [],
}: {
  title: string;
  lead: string;
  links: OutroLink[];
  /** Landesverband stories to offer, in this order. */
  stories?: readonly { lvId: LandesverbandId; name: string }[];
  /** A picture above the title, in place of the eyebrow. */
  hero?: ReactNode;
  /** Landesverbände whose photos the hero shows, for the credit line. */
  heroPhotos?: readonly LandesverbandId[];
}) {
  const credit = photoCredit([...heroPhotos, ...stories.map((story) => story.lvId)]);
  return (
    <>
      {hero ?? <Eyebrow>Grünerator Wrapped 2026</Eyebrow>}
      <Display>{title}</Display>
      <Lead>{lead}</Lead>
      {stories.length > 0 && (
        <motion.div variants={ENTER.rise} className="wr-more">
          <ul className="wr-more__lvs" aria-label="Wrapped der Landesverbände">
            {stories.map((story) => (
              <li key={story.lvId}>
                <Link
                  to={`/wrapped/${story.lvId}`}
                  className="wr-more__lv"
                  aria-label={`Wrapped ${story.name}`}
                >
                  <Photo lvId={story.lvId} className="wr-photo wr-photo--tile" />
                </Link>
              </li>
            ))}
          </ul>
        </motion.div>
      )}
      <motion.ul variants={ENTER.rise} className="wr-links">
        {links.map((link) => (
          <li key={link.to}>
            <Link to={link.to} className="wr-link">
              {link.label}
            </Link>
          </li>
        ))}
        <li>
          <a href={BUNDESTAG_WRAPPED} target="_blank" rel="noopener noreferrer" className="wr-link">
            Bundestag Wrapped
            <span className="sr-only"> (öffnet in neuem Tab)</span>
            <span aria-hidden="true"> ↗</span>
          </a>
        </li>
      </motion.ul>
      {credit && (
        <motion.p variants={ENTER.fade} className="wr-credit">
          {credit}
        </motion.p>
      )}
    </>
  );
}
