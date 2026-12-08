import { TTS_VOICE_SAMPLE_TEXT } from '@gruenerator/shared/settings';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import VoicePicker from './VoicePicker';

// WCAG 1.2.1: the audio-only "Hörprobe" needs a text alternative.
describe('VoicePicker', () => {
  it('shows the sample sentence as text and ties it to the play button', () => {
    render(<VoicePicker value="1930" onChange={vi.fn()} />);
    const sentence = screen.getByText(new RegExp(TTS_VOICE_SAMPLE_TEXT.slice(0, 30)));
    expect(sentence).toBeVisible();
    expect(screen.getByRole('button', { name: 'Hörprobe abspielen' })).toHaveAccessibleDescription(
      `Hörprobe: „${TTS_VOICE_SAMPLE_TEXT}“`
    );
  });
});
