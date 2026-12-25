import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../../../../test-utils';
import { FIELD_IDS } from '../../../types';
import { DEFAULT_FIELDS } from '../../../utils/boardDefaults';

import { FieldsSection } from './FieldsSection';

import type { Field } from '../../../types';

const custom: Field = {
  id: 'field-kanal-abc',
  name: 'Kanal',
  type: 'text',
  typeOptions: {},
  order: 20,
};

function setup() {
  const updateField = vi.fn();
  renderWithProviders(
    <FieldsSection
      fields={[...DEFAULT_FIELDS, custom]}
      addField={vi.fn()}
      updateField={updateField}
      removeField={vi.fn()}
    />
  );
  return updateField;
}

describe('FieldsSection', () => {
  it('offers deleting for custom fields only', () => {
    setup();
    const buttons = screen.getAllByRole('button', { name: /^Feld .* löschen$/ });
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Feld „Kanal" löschen']);
  });

  it('still renames system fields and adds options to them', () => {
    const updateField = setup();
    const title = screen.getByDisplayValue('Titel');
    fireEvent.change(title, { target: { value: 'Aufgabe' } });
    fireEvent.blur(title);
    expect(updateField).toHaveBeenCalledWith(FIELD_IDS.TITLE, { name: 'Aufgabe' });

    const [statusOption] = screen.getAllByPlaceholderText('Option hinzufügen…');
    fireEvent.change(statusOption, { target: { value: 'Geprüft' } });
    fireEvent.keyDown(statusOption, { key: 'Enter' });
    expect(updateField).toHaveBeenCalledWith(FIELD_IDS.STATUS, expect.anything());
  });
});
