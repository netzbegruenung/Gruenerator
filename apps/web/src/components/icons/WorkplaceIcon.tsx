import type { SVGProps } from 'react';

/**
 * Workplace: four panels of different sizes, like the strip and library of the
 * page itself; the tall one shows a picture (hill and sun), because designs are
 * half of what lives there. Drawn on the Phosphor grid of the other nav icons
 * (24 × 24, stroke 1.5, round joins) and kept out of react-icons so it costs
 * nothing on the boot path.
 */
const WorkplaceIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    width="1em"
    height="1em"
    {...props}
  >
    <rect x="3" y="3" width="7.5" height="9" rx="1.5" />
    <rect x="3" y="15" width="7.5" height="6" rx="1.5" />
    <rect x="13.5" y="3" width="7.5" height="5.5" rx="1.5" />
    <rect x="13.5" y="11.5" width="7.5" height="9.5" rx="1.5" />
    <path d="m13.5 19 2.7-2.7a.8.8 0 0 1 1.1 0L21 20" />
    <circle cx="18.6" cy="14.4" r=".9" fill="currentColor" stroke="none" />
  </svg>
);

export default WorkplaceIcon;
