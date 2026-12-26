import type { ReactNode } from 'react';
import { useNavbarSecondaryMenu } from '@docusaurus/theme-common/internal';

// The docs sidebar in narrow windows, without the theme's back button: the main
// menu behind it only holds the link to the app, which the navbar shows itself.
export default function SecondaryMenu(): ReactNode {
  return useNavbarSecondaryMenu().content;
}
