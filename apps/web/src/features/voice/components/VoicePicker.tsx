import { DEFAULT_TTS_VOICE_ID, type TtsVoiceId } from '@gruenerator/contracts';
import {
  TTS_VOICES,
  TTS_VOICE_AGE_LABEL,
  TTS_VOICE_SAMPLE_TEXT,
  ttsVoiceLabel,
  ttsVoiceSampleUrl,
} from '@gruenerator/shared/settings';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@gruenerator/ui';
import { Volume2 } from 'lucide-react';
import { useId, useRef } from 'react';

interface VoicePickerProps {
  value: TtsVoiceId;
  onChange: (voiceId: TtsVoiceId) => void;
}

/**
 * The same picker as in the settings, minus the profile write: choosing a
 * voice here is for this recording only.
 */
export default function VoicePicker({ value, onChange }: VoicePickerProps) {
  const sampleRef = useRef<HTMLAudioElement>(null);
  const sampleTextId = useId();
  const playSample = () => {
    const audio = sampleRef.current;
    if (!audio) return;
    audio.src = ttsVoiceSampleUrl(value);
    void audio.play().catch(() => undefined);
  };

  return (
    <div className="flex flex-col gap-xxs">
      <div className="flex items-center gap-xs">
        <Select value={value} onValueChange={(next) => onChange(next as TtsVoiceId)}>
          <SelectTrigger className="min-w-0 flex-1" aria-label="Stimme">
            <SelectValue>{ttsVoiceLabel(value)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {TTS_VOICES.map((voice) => (
              <SelectItem key={voice.id} value={voice.id}>
                {ttsVoiceLabel(voice.id)}
                <span className="text-muted-foreground"> · {TTS_VOICE_AGE_LABEL[voice.age]}</span>
                {voice.id === DEFAULT_TTS_VOICE_ID ? (
                  <span className="text-muted-foreground"> · Standard</span>
                ) : null}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="icon"
          onClick={playSample}
          aria-label="Hörprobe abspielen"
          aria-describedby={sampleTextId}
          title="Hörprobe abspielen"
          className="size-10 shrink-0"
        >
          <Volume2 aria-hidden="true" />
        </Button>
        {/* eslint-disable-next-line jsx-a11y/media-has-caption -- one spoken sentence, shown as text below */}
        <audio ref={sampleRef} preload="none" />
      </div>
      {/* Text alternative for the audio-only sample (WCAG 1.2.1). */}
      <p id={sampleTextId} className="m-0 text-xs text-muted-foreground">
        Hörprobe: „{TTS_VOICE_SAMPLE_TEXT}“
      </p>
    </div>
  );
}
