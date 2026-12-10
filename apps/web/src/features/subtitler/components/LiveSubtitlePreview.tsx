import type React from 'react';
import { useMemo } from 'react';

import { useAuthStore } from '../../../stores/authStore';
import SubtitleStylingService from '../utils/subtitleStylingService';

import type {
  SubtitleSegment,
  VideoMetadata,
  StylePreference,
  HeightPreference,
  SubtitlePreference,
} from '../types';

interface LiveSubtitlePreviewProps {
  editableSubtitles: SubtitleSegment[];
  currentTimeInSeconds: number;
  videoMetadata: VideoMetadata | null;
  stylePreference?: StylePreference;
  heightPreference?: HeightPreference;
  subtitlePreference?: SubtitlePreference;
}

const LiveSubtitlePreview: React.FC<LiveSubtitlePreviewProps> = ({
  editableSubtitles,
  currentTimeInSeconds,
  videoMetadata,
  stylePreference = 'standard',
  heightPreference = 'tief',
  subtitlePreference = 'manual',
}) => {
  const locale = useAuthStore((state) => state.locale);
  const isAustrian = locale === 'de-AT';

  const activeSegment = useMemo(() => {
    return SubtitleStylingService.findActiveSegment(editableSubtitles, currentTimeInSeconds);
  }, [editableSubtitles, currentTimeInSeconds]);

  const calculatedStyles = useMemo(() => {
    return SubtitleStylingService.calculateStyles(
      videoMetadata,
      editableSubtitles,
      subtitlePreference,
      stylePreference
    );
  }, [videoMetadata, editableSubtitles, subtitlePreference, stylePreference]);

  const getStyleForPreference = useMemo((): React.CSSProperties => {
    const baseStyles: React.CSSProperties = {
      // AT preview references the Gotham Narrow Ultra brand font without shipping a
      // (licensed) web font: it renders where the font is installed locally and
      // falls back to a narrow sans otherwise. Final video is burned in server-side.
      fontFamily: isAustrian
        ? "'Gotham Narrow Ultra', 'Gotham Narrow', 'Arial Narrow', Arial, sans-serif"
        : "'GrueneType', Arial, sans-serif",
      fontWeight: isAustrian ? 900 : 'bold',
      color: '#ffffff',
      textAlign: 'center',
      lineHeight: '1.2',
      maxWidth: '100%',
      wordWrap: 'break-word',
      hyphens: 'auto',
    };

    switch (stylePreference) {
      case 'clean':
        return {
          ...baseStyles,
          backgroundColor: 'transparent',
          textShadow: 'none',
          padding: '0',
          borderRadius: '0',
        };

      case 'shadow':
        return {
          ...baseStyles,
          backgroundColor: 'transparent',
          textShadow: '0 2px 8px rgba(0, 0, 0, 0.8), 0 0 4px rgba(0, 0, 0, 0.6)',
          padding: '0',
          borderRadius: '0',
        };

      case 'tanne':
        return {
          ...baseStyles,
          backgroundColor: isAustrian ? '#6baa25' : '#005538',
          textShadow: 'none',
          padding: '0.2em 0.4em',
          borderRadius: '0.1em',
        };

      case 'standard':
      default:
        return {
          ...baseStyles,
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          textShadow:
            '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 -1px 0 #000, 0 1px 0 #000, -1px 0 0 #000, 1px 0 0 #000',
          padding: '0.2em 0.4em',
          borderRadius: '0.1em',
        };
    }
  }, [stylePreference, isAustrian]);

  if (!activeSegment || !videoMetadata) {
    return null;
  }

  const { fontSize, marginL, marginR } = calculatedStyles;

  const isMobile = window.innerWidth <= 768;

  const relativeMarginV = heightPreference === 'tief' ? 20 : 33;

  let relativeFontSize;
  if (isMobile) {
    relativeFontSize = Math.min(3.5, Math.max(2, (fontSize / videoMetadata.height) * 8));
  } else {
    relativeFontSize = videoMetadata.height > 0 ? (fontSize / videoMetadata.height) * 20 : 1.5;
  }

  const containerStyles: React.CSSProperties = {
    position: 'absolute',
    bottom: `${relativeMarginV}%`,
    left: `${marginL}px`,
    right: `${marginR}px`,
    zIndex: 10,
    pointerEvents: 'none',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-end',
  };

  const textStyles: React.CSSProperties = {
    ...getStyleForPreference,
    fontSize: `${relativeFontSize}vw`,
  };

  if (isMobile) {
    textStyles.fontSize = 'clamp(14px, 3vw, 18px)';
    textStyles.lineHeight = '1.1';
  }

  return (
    <div className="pointer-events-none" style={containerStyles}>
      <div className="antialiased" style={textStyles}>
        {activeSegment.text}
      </div>
    </div>
  );
};

export default LiveSubtitlePreview;
