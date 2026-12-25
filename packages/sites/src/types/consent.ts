export type EmbedPlatform = 'instagram' | 'youtube' | 'twitter';

export interface PlatformConsent {
  granted: boolean;
  remember: boolean;
  timestamp?: string;
}
