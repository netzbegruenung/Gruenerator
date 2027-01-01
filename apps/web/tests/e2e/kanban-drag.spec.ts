/**
 * Dragging a card between columns, in a real browser (GlitchTip 742).
 *
 * Moving a card into the hovered column resizes both columns. The drop target
 * used to flip back because of that, and the card bounced between the columns
 * until React aborted with „Maximum update depth exceeded“ (#185). jsdom has no
 * layout and stays green on the broken code, hence this lane.
 */
import { expect, test } from '@playwright/test';

test('eine Karte wechselt die Spalte höchstens einmal je Mausbewegung', async ({ page }) => {
  await page.goto('/tests/e2e/harness/kanban-drag.html', { waitUntil: 'domcontentloaded' });
  const card = page.getByTestId('hoch');
  await card.waitFor();
  const box = (await card.boundingBox())!;
  const target = (await page.getByTestId('arbeit').boundingBox())!;

  await page.mouse.move(box.x + 100, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 110, box.y + 15);

  const state = () => page.evaluate(() => window.__kanbanDragHarness!);
  let before = (await state()).changes;
  for (let x = box.x + 110; x < target.x + target.width / 2; x += 15) {
    await page.mouse.move(x, box.y - 25);
    // A bounce runs on by itself after the pointer stopped.
    await page.waitForTimeout(60);
    const { changes, errors } = await state();
    expect(errors).toEqual([]);
    expect(changes - before, `x = ${x}`).toBeLessThanOrEqual(1);
    before = changes;
  }
  await page.mouse.up();

  await expect(page.getByTestId('arbeit').getByTestId('hoch')).toBeVisible();
});
