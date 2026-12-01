import { pageLayers } from '../pageLayers';
import { registerSidebarPanel } from '../sidebarPanels';

import { FieldLayer } from './FieldOverlay';
import { FieldsPanel } from './FieldsPanel';
import { SignatureToolLayer } from './SignatureToolLayer';

let registered = false;

/** Registers the fields panel and the field/signature layers (idempotent). */
export function registerFill(): void {
  if (registered) return;
  registered = true;
  registerSidebarPanel('fields', FieldsPanel);
  pageLayers.push(
    { id: 'fields', render: (page, ctx) => <FieldLayer page={page} ctx={ctx} /> },
    { id: 'signature-tool', render: (page, ctx) => <SignatureToolLayer page={page} ctx={ctx} /> }
  );
}
