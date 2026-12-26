import type { ReactNode } from 'react';
import { FiSidebar } from 'react-icons/fi';
import type { Props } from '@theme/Icon/Menu';

// The same sidebar icon as in the app instead of the three-line hamburger.
export default function IconMenu({ className }: Props): ReactNode {
  return <FiSidebar className={className} size={22} aria-hidden="true" />;
}
