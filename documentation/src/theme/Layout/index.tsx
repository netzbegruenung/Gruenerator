import type { ReactNode } from 'react';
import useRouteContext from '@docusaurus/useRouteContext';
import Layout from '@theme-original/Layout';
import type { Props } from '@theme/Layout';
import SidebarFrame from '@site/src/components/SidebarFrame';

// Doc pages bring their own sidebar. Every other page (start page, search
// results, 404) gets the same one here.
export default function LayoutWrapper({ children, ...props }: Props): ReactNode {
  const isDocs = useRouteContext().plugin.name === 'docusaurus-plugin-content-docs';
  return <Layout {...props}>{isDocs ? children : <SidebarFrame>{children}</SidebarFrame>}</Layout>;
}
