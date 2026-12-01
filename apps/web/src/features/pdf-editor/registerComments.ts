import { createElement } from 'react';

import { CommentLayer } from './CommentLayer';
import { CommentsPanel } from './CommentsPanel';
import { pageLayers } from './pageLayers';
import { registerSidebarPanel } from './sidebarPanels';

// Side-effect module (imported by the page): registers the comment pins layer and the comments panel once.
if (!pageLayers.some((l) => l.id === 'comments')) {
  pageLayers.push({
    id: 'comments',
    render: (page, ctx) => (ctx.guest ? null : createElement(CommentLayer, { page, ctx })),
  });
}
registerSidebarPanel('comments', CommentsPanel);
