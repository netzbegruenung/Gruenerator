// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import type { FUniver } from '@univerjs/presets';
import type { FWorkbook } from '@univerjs/preset-sheets-core';

// Smoke test of the chat-batch tracker against the INSTALLED Univer, no injector mock:
// it reads a protected member, so a Univer bump that breaks the cast must turn this red.
// Same setup as applySheetOperations.univer.test.ts.
// (original note) Runs the AI ops against a real, headless Univer instead of a fake: the
// facade's spelling quirks (right-align is 'normal', freeze uses -1 for "no
// split") are exactly what a fake would encode wrongly in both places.
//
// Not covered here, because their commands come from UI plugins that need the
// full workbench: find_replace (find-replace service) and fit-to-content
// widths (sheet.command.set-col-auto-width, registered by sheets-ui).
//
// The presets import their UI halves, which touch Path2D at module scope;
// jsdom has none. Stub it before the dynamic imports below.
(globalThis as { Path2D?: unknown }).Path2D ??= class {};

const { LocaleType, Univer, UniverInstanceType } = await import('@univerjs/core');
const { FUniver: FUniverImpl } = await import('@univerjs/core/facade');
const core = await import('@univerjs/preset-sheets-core');
const { default: deDE } = await import('@univerjs/preset-sheets-core/locales/de-DE');
const { UniverSheetsConditionalFormattingPlugin } =
  await import('@univerjs/preset-sheets-conditional-formatting');
const { UniverDataValidationPlugin, UniverSheetsDataValidationPlugin } =
  await import('@univerjs/preset-sheets-data-validation');
const { UniverSheetsFilterPlugin } = await import('@univerjs/preset-sheets-filter');
const { UniverSheetsHyperLinkPlugin } = await import('@univerjs/preset-sheets-hyper-link');
const { UniverSheetsNotePlugin } = await import('@univerjs/preset-sheets-note');
const { UniverSheetsSortPlugin } = await import('@univerjs/preset-sheets-sort');
const { UniverSheetsTablePlugin } = await import('@univerjs/preset-sheets-table');
const { applySheetOperations } = await import('./applySheetOperations.js');
const { beginChatBatch } = await import('./undoSteps.js');

function setup(): { api: FUniver; workbook: FWorkbook } {
  const univer = new Univer({ locale: LocaleType.DE_DE, locales: { [LocaleType.DE_DE]: deDE } });
  for (const plugin of [
    core.UniverRenderEnginePlugin,
    core.UniverFormulaEnginePlugin,
    core.UniverSheetsPlugin,
    core.UniverSheetsFormulaPlugin,
    UniverSheetsConditionalFormattingPlugin,
    UniverDataValidationPlugin,
    UniverSheetsDataValidationPlugin,
    UniverSheetsFilterPlugin,
    UniverSheetsSortPlugin,
    UniverSheetsTablePlugin,
    UniverSheetsNotePlugin,
    UniverSheetsHyperLinkPlugin,
  ]) {
    univer.registerPlugin(plugin as never);
  }
  const rows = [
    ['Ort', 'Stimmen'],
    ['Altstadt', 120],
    ['Nordstadt', 80],
    ['Altstadt Ost', 45],
  ];
  const cellData = Object.fromEntries(
    rows.map((row, r) => [r, Object.fromEntries(row.map((v, c) => [c, { v }]))])
  );
  univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
    id: 'wb',
    sheetOrder: ['s1'],
    sheets: { s1: { id: 's1', name: 'Wahl', cellData, rowCount: 100, columnCount: 20 } },
  });
  const api = FUniverImpl.newAPI(univer) as unknown as FUniver;
  return { api, workbook: api.getActiveWorkbook()! };
}

const A1 = { type: 'set_range_values' as const, range: 'A1', values: [['neu']] };
const B1 = { type: 'set_range_values' as const, range: 'B1', values: [['neu']] };

describe('beginChatBatch against the installed Univer', () => {
  it('counts the batch steps and undoing exactly them restores the sheet', async () => {
    const { api, workbook } = setup();
    const sheet = workbook.getActiveSheet();
    const tracker = beginChatBatch(api);
    await applySheetOperations(workbook, [A1, B1], api);
    const steps = tracker.steps();
    expect(steps).toBeGreaterThanOrEqual(1);
    expect(sheet.getRange('A1').getValue()).toBe('neu');
    // The workbook's own undo: `univerAPI.undo()` needs a focused unit, which a headless
    // instance does not have.
    for (let i = 0; i < steps; i++) await workbook.undo();
    expect(sheet.getRange('A1').getValue()).toBe('Ort');
    expect(sheet.getRange('B1').getValue()).toBe('Stimmen');
  });

  it('reports a later command of the person, once', async () => {
    const { api, workbook } = setup();
    const tracker = beginChatBatch(api);
    await applySheetOperations(workbook, [A1], api);
    const onChange = vi.fn();
    tracker.watchForeignChanges(onChange);
    expect(onChange).not.toHaveBeenCalled();
    workbook.getActiveSheet().getRange('D1').setValue('mein Edit');
    workbook.getActiveSheet().getRange('D2').setValue('noch einer');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('reports a change that arrives from a collab peer', async () => {
    const { api, workbook } = setup();
    const tracker = beginChatBatch(api);
    await applySheetOperations(workbook, [A1], api);
    const onChange = vi.fn();
    tracker.watchForeignChanges(onChange);
    await api.executeCommand(
      'sheet.mutation.set-range-values',
      {
        unitId: 'wb',
        subUnitId: 's1',
        cellValue: { 5: { 5: { v: 'peer' } } },
      },
      { onlyLocal: true, fromCollab: true }
    );
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('stays quiet for selection changes', async () => {
    const { api, workbook } = setup();
    const tracker = beginChatBatch(api);
    await applySheetOperations(workbook, [A1], api);
    const onChange = vi.fn();
    tracker.watchForeignChanges(onChange);
    workbook.getActiveSheet().getRange('C3').activate();
    expect(onChange).not.toHaveBeenCalled();
  });
});
