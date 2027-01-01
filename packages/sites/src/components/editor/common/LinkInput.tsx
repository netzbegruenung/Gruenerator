import { pageLinkTarget, SITE_URL_MAX } from '@gruenerator/contracts';
import { Button, Input } from '@gruenerator/ui';

import { useDraft } from '../../../draft/SiteDraftContext';
import { useDraftFormat } from '../../../draft/useDraftFormat';

import { linkDisplayValue, linkSuggestionsFor } from './linkSuggestions';

interface LinkInputProps {
  id: string;
  value: string;
  onChange: (link: string) => void;
  inputRef: (element: HTMLInputElement | null) => void;
  onFocus: () => void;
  onBlur: () => void;
}

/** A button link with the suggested targets; a link to a page shows the page's title. */
export function LinkInput({ id, value, onChange, inputRef, onFocus, onBlur }: LinkInputProps) {
  const pages = useDraft((d) => d.pages);
  const isPageLink = pageLinkTarget(value) !== null;
  // A form has no anchors and no subpages: only the full addresses lead anywhere.
  const isForm = useDraftFormat() !== null;
  const suggestions = linkSuggestionsFor(pages).filter(
    (suggestion) => !isForm || suggestion.link.startsWith('https://')
  );
  return (
    <>
      <Input
        ref={inputRef}
        id={id}
        type={isPageLink ? 'text' : 'url'}
        value={linkDisplayValue(value, pages)}
        readOnly={isPageLink}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={isForm ? 'https://... oder mailto:...' : 'https://... oder #section'}
        maxLength={SITE_URL_MAX}
      />
      <div className="flex gap-1.5 mt-2 flex-wrap">
        {suggestions.map((suggestion) => (
          <Button
            key={suggestion.link}
            type="button"
            size="xs"
            variant={value === suggestion.link ? 'secondary' : 'outline'}
            aria-pressed={value === suggestion.link}
            onClick={() => onChange(suggestion.link)}
          >
            {suggestion.label}
          </Button>
        ))}
        {isPageLink && (
          <Button type="button" size="xs" variant="ghost" onClick={() => onChange('')}>
            Anderen Link eingeben
          </Button>
        )}
      </div>
    </>
  );
}
