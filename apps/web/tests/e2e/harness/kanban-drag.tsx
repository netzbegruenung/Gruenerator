/**
 * Dev-only harness for `kanban-drag.spec.ts`: the board's kanban with two cards
 * of different height, without login, backend or Yjs.
 *
 * Served by the Vite dev server at /tests/e2e/harness/kanban-drag.html. It is
 * NOT part of the production build: `vite build` only walks index.html's graph.
 */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import {
  KanbanBoard,
  KanbanCard,
  KanbanCards,
  KanbanProvider,
} from '../../../src/components/kibo-ui/kanban';

import { type KanbanDragHarness } from './kanbanDragHarness';

import '../../../src/assets/styles/index.css';

const columns = ['offen', 'arbeit', 'fertig'].map((id) => ({ id, name: id }));
const initial = [
  { id: 'hoch', name: 'Hohe Karte', column: 'offen', height: 260 },
  { id: 'flach', name: 'Flache Karte', column: 'offen', height: 80 },
];
type Item = (typeof initial)[number];

const harness: KanbanDragHarness = { changes: 0, errors: [] };
window.__kanbanDragHarness = harness;

function Harness() {
  const [data, setData] = useState(initial);
  return (
    <KanbanProvider
      columns={columns}
      data={data}
      className="items-start"
      onDataChange={(next) => {
        harness.changes += 1;
        setData(next);
      }}
    >
      {(column) => (
        <div key={column.id} data-testid={column.id}>
          <KanbanBoard id={column.id} draggable>
            <div style={{ height: 40 }}>{column.name}</div>
            <KanbanCards<Item> id={column.id}>
              {(item) => (
                <KanbanCard key={item.id} {...item}>
                  <div data-testid={item.id} style={{ height: item.height }}>
                    {item.name}
                  </div>
                </KanbanCard>
              )}
            </KanbanCards>
          </KanbanBoard>
        </div>
      )}
    </KanbanProvider>
  );
}

createRoot(document.getElementById('root')!, {
  onUncaughtError: (error) => harness.errors.push(String(error)),
}).render(<Harness />);
