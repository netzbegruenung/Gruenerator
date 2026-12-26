import { useState, type ReactNode } from 'react';
import { DocsSidebarProvider, DocsVersionProvider } from '@docusaurus/plugin-content-docs/client';
import DocRootLayoutSidebar from '@theme/DocRoot/Layout/Sidebar';
// The props Docusaurus gives the /docs route. The file name is a hash of that
// path, so it only changes if routeBasePath does — and then the build fails.
import docsRoute from '@generated/docusaurus-plugin-content-docs/default/p/docs-175.json';
import styles from './styles.module.css';

const SIDEBAR = 'docsSidebar';

/** Puts the docs sidebar next to content that is not a doc page itself. */
export default function SidebarFrame({ children }: { children: ReactNode }): ReactNode {
  const [hidden, setHidden] = useState(false);
  const { version } = docsRoute;
  const items = version.docsSidebars[SIDEBAR];

  return (
    <DocsVersionProvider version={version}>
      <DocsSidebarProvider name={SIDEBAR} items={items}>
        <div className={styles.frame}>
          <DocRootLayoutSidebar
            sidebar={items}
            hiddenSidebarContainer={hidden}
            setHiddenSidebarContainer={setHidden}
          />
          <div className={styles.content}>{children}</div>
        </div>
      </DocsSidebarProvider>
    </DocsVersionProvider>
  );
}
