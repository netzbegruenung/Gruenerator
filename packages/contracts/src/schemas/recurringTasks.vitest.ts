import { describe, expect, it } from 'vitest';

import { createRecurringTaskBodySchema, updateRecurringTaskBodySchema } from './recurringTasks.js';

describe('recurring task bodies', () => {
  it('a new task opens a new chat per run unless asked otherwise', () => {
    const body = createRecurringTaskBodySchema.parse({
      title: 'Nachrichten',
      instruction: 'Nachrichten des Tages',
      recurrence: { frequency: 'daily', hour: 9, minute: 0 },
    });
    expect(body).toMatchObject({
      delivery: 'document',
      emailNotify: true,
      allowWrites: false,
      continueThread: false,
      timezone: 'Europe/Berlin',
      locale: 'de-DE',
      enabled: true,
    });
  });

  // Zod 4 applies defaults inside `.partial()`: pausing a task used to reset its
  // delivery, and an app without `continueThread` would switch it off on save.
  it('a PATCH carries only what the client sent', () => {
    expect(updateRecurringTaskBodySchema.parse({ enabled: false })).toEqual({ enabled: false });
  });
});
