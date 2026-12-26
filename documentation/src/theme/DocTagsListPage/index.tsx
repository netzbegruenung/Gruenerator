import type { ReactNode } from 'react';
import Page from '@theme-original/DocTagsListPage';
import type { Props } from '@theme/DocTagsListPage';
import SidebarFrame from '@site/src/components/SidebarFrame';

// The docs plugin renders tag pages without a sidebar.
export default function DocTagsListPage(props: Props): ReactNode {
  return (
    <SidebarFrame>
      <Page {...props} />
    </SidebarFrame>
  );
}
