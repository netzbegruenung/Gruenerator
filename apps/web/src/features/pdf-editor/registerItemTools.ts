import { createElement } from 'react';

import { OverlayLayer } from './OverlayLayer';
import { pageLayers } from './pageLayers';
import { PropertiesPanel } from './PropertiesPanel';
import { registerSidebarPanel } from './sidebarPanels';

// Side-effect module (imported by the page): registers the item layer and the properties panel once.
if (!pageLayers.some((l) => l.id === 'items')) {
  pageLayers.push({
    id: 'items',
    render: (page, ctx) => createElement(OverlayLayer, { page, ctx }),
  });
}
registerSidebarPanel('properties', PropertiesPanel);
