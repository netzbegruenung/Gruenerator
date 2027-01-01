import { type MeetingTask, type MeetingVoice, voiceLabel } from '@gruenerator/contracts';

/** Who speaks. „Du“ only for the owner: nobody else is told which voice is theirs. */
export const speakerName = (voices: readonly MeetingVoice[], id: string): string =>
  voices.some((voice) => voice.id === id && voice.isMe) ? 'Du' : voiceLabel(voices, id);

/** Who does it: one of the voices, or somebody they talked about. */
export const personName = (
  voices: readonly MeetingVoice[],
  { voice, person }: Pick<MeetingTask, 'voice' | 'person'>
): string | null => (voice === null ? person : speakerName(voices, voice));
