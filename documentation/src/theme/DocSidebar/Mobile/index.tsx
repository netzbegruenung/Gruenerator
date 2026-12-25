import { useMemo, type ReactNode } from 'react';
import Mobile from '@theme-original/DocSidebar/Mobile';
import type { Props } from '@theme/DocSidebar/Mobile';
import type { PropSidebarItem } from '@docusaurus/plugin-content-docs';

// On a phone the fully open sidebar is some 45 links long. Here its categories
// collapse; the theme opens the one that holds the current page. They lose their
// link so that a tap on the name opens the group instead of leaving the page.
function collapse(items: readonly PropSidebarItem[]): PropSidebarItem[] {
  return items.map((item) => {
    if (item.type !== 'category') return item;
    const { href: _href, ...category } = item;
    return { ...category, collapsible: true, collapsed: true, items: collapse(item.items) };
  });
}

export default function DocSidebarMobile(props: Props): ReactNode {
  const sidebar = useMemo(() => collapse(props.sidebar), [props.sidebar]);
  return <Mobile {...props} sidebar={sidebar} />;
}
