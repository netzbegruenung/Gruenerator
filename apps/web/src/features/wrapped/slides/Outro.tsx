import { type LandesverbandId } from '@gruenerator/contracts';
import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { ENTER } from '../engine/motion';
import { lvOption } from '../stories/lvStory';

import { photoCredit } from './Match';
import { Display, Eyebrow, Lead } from './parts';
import { Gear } from './shapes';

export interface OutroLink {
  to: string;
  label: string;
}

/**
 * The last slide: where to go next. Other Landesverband stories as a row of
 * shape cards, scrolled sideways, then the remaining links.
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
  const credit = photoCredit(heroPhotos);
  return (
    <>
      <Gear className="wr-outro-gear" />
      {hero ?? <Eyebrow>Grünerator Wrapped 2026</Eyebrow>}
      <Display>{title}</Display>
      <Lead>{lead}</Lead>
      {stories.length > 0 && (
        <motion.ul
          variants={ENTER.rise}
          className="wr-lvcards"
          aria-label="Wrapped der Landesverbände"
        >
          {stories.map((story) => (
            <li key={story.lvId} className="wr-toned wr-shaped">
              <Link
                to={`/wrapped/${story.lvId}`}
                className="wr-lvcard"
                aria-label={`Wrapped ${story.name}`}
              >
                {lvOption(story.lvId)}
              </Link>
            </li>
          ))}
        </motion.ul>
      )}
      {links.length > 0 && (
        <motion.ul variants={ENTER.rise} className="wr-links">
          {links.map((link) => (
            <li key={link.to}>
              <Link to={link.to} className="wr-link">
                {link.label}
              </Link>
            </li>
          ))}
        </motion.ul>
      )}
      {credit && (
        <motion.p variants={ENTER.fade} className="wr-credit">
          {credit}
        </motion.p>
      )}
    </>
  );
}
