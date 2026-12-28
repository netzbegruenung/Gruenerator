/** @jsxRuntime automatic @jsxImportSource react */
import { nameLines } from '../../model/format.js';

import { type FormatDesignProps, FormatPage } from './FormatPage.js';

export function CardKarte({ snapshot, links }: FormatDesignProps<'card'>) {
  return (
    <FormatPage snapshot={snapshot} links={links} design="card-karte" tone="sand">
      <h1 data-field="site_title">{nameLines(snapshot.site_title).join(' ')}</h1>
    </FormatPage>
  );
}
