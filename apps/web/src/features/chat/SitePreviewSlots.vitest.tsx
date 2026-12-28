import {
  CreatedSitePreviewContext,
  SITE_FORM_DESIGN_NAMES,
  SiteFormPreviewContext,
} from '@gruenerator/chat';
import { formatGroups } from '@gruenerator/sites';
import { render } from '@testing-library/react';
import { useContext } from 'react';
import { describe, expect, it } from 'vitest';

import { SitePreviewSlots } from './SitePreviewSlots';

describe('SitePreviewSlots', () => {
  it('hands the chat both previews', () => {
    const seen: unknown[] = [];
    function Probe() {
      seen.push(useContext(SiteFormPreviewContext), useContext(CreatedSitePreviewContext));
      return null;
    }
    render(
      <SitePreviewSlots>
        <Probe />
      </SitePreviewSlots>
    );
    expect(seen).toEqual([expect.any(Function), expect.any(Function)]);
  });

  it('names the designs in the chat as the overview page does', () => {
    const designs = formatGroups('de-DE').flatMap((group) => group.designs);
    expect(designs).toHaveLength(6);
    for (const { format, name } of designs) {
      expect(SITE_FORM_DESIGN_NAMES[format.design!]).toBe(name);
    }
  });
});
