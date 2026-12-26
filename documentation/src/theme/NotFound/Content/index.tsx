import type { ReactNode } from 'react';
import useRouteContext from '@docusaurus/useRouteContext';
import Content from '@theme-original/NotFound/Content';
import type { Props } from '@theme/NotFound/Content';
import SidebarFrame from '@site/src/components/SidebarFrame';

// An unknown address below /docs is rendered by the docs plugin, without a
// sidebar. Outside /docs, src/theme/Layout has already added it.
export default function NotFoundContent(props: Props): ReactNode {
  const isDocs = useRouteContext().plugin.name === 'docusaurus-plugin-content-docs';
  const content = <Content {...props} />;
  return isDocs ? <SidebarFrame>{content}</SidebarFrame> : content;
}
