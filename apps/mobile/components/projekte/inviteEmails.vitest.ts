import { describe, expect, it } from 'vitest';

import { parseInviteEmails } from './inviteEmails';

describe('parseInviteEmails', () => {
  it('splits on comma, semicolon and whitespace and drops duplicates', () => {
    expect(parseInviteEmails(' Lena@gruene.de, tom@gruene.de;\nlena@gruene.de ')).toEqual([
      'lena@gruene.de',
      'tom@gruene.de',
    ]);
    expect(parseInviteEmails(' \n')).toEqual([]);
  });
});
