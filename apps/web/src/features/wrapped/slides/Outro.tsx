import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { ENTER } from '../engine/motion';

import { Display, Eyebrow, Lead } from './parts';

export interface OutroLink {
  to: string;
  label: string;
}

export function Outro({
  title,
  lead,
  links,
  hero = null,
}: {
  title: string;
  lead: string;
  links: OutroLink[];
  /** A picture between the eyebrow and the title. */
  hero?: ReactNode;
}) {
  return (
    <>
      <Eyebrow>Grünerator Wrapped 2026</Eyebrow>
      {hero}
      <Display>{title}</Display>
      <Lead>{lead}</Lead>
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
    </>
  );
}
