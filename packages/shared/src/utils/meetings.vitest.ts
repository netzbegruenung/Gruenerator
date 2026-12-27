import { describe, expect, it } from 'vitest';

import { appointmentPath, appointmentProjectRef } from './meetings.js';

describe('appointment links', () => {
  it('writes the own calendar as „mein“ and a project by its ref', () => {
    expect(appointmentPath(null, 'e1')).toBe('/meetings/kalender/mein?termin=e1');
    expect(appointmentPath('ortsverband-ab12cd', 'e1')).toBe(
      '/meetings/kalender/ortsverband-ab12cd?termin=e1'
    );
  });

  it('reads the project back, and none for the own calendar or another page', () => {
    expect(appointmentProjectRef(appointmentPath('ortsverband-ab12cd', 'e1'))).toBe(
      'ortsverband-ab12cd'
    );
    expect(appointmentProjectRef(appointmentPath(null, 'e1'))).toBeNull();
    expect(appointmentProjectRef('/meetings/aufnahme-ab12cd')).toBeNull();
  });
});
