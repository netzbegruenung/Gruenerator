import type { ReactNode } from 'react';
import Page from '@theme-original/DocTagDocListPage';
import type { Props } from '@theme/DocTagDocListPage';
import SidebarFrame from '@site/src/components/SidebarFrame';

// The docs plugin renders tag pages without a sidebar.
export default function DocTagDocListPage(props: Props): ReactNode {
  return (
    <SidebarFrame>
      <Page {...props} />
    </SidebarFrame>
  );
}
