import { useState, type ReactNode } from 'react';
import { DocsSidebarProvider, DocsVersionProvider } from '@docusaurus/plugin-content-docs/client';
import DocRootLayoutSidebar from '@theme/DocRoot/Layout/Sidebar';
// The props Docusaurus gives the /docs route. The file name is a hash Docusaurus
// derives from that path, not a documented contract. If the build cannot find it
// any more, look up the new name in
// .docusaurus/docusaurus-plugin-content-docs/default/p/ after a build and change
// it here and in src/generated-docs.d.ts.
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
