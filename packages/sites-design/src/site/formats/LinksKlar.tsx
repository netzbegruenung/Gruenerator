/** @jsxRuntime automatic @jsxImportSource react */
import { nameLines } from '../../model/format.js';

import { type FormatDesignProps, FormatPage } from './FormatPage.js';

export function LinksKlar({ snapshot, links }: FormatDesignProps<'links'>) {
  return (
    <FormatPage snapshot={snapshot} links={links} design="links-klar" tone="sand">
      <h1 data-field="site_title">{nameLines(snapshot.site_title).join(' ')}</h1>
    </FormatPage>
  );
}
