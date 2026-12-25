/**
 * Share Utils - Web-specific sharing functionality
 * Re-exports platform-agnostic code from @gruenerator/shared
 */

// Re-export platform-agnostic functions from shared package
export {
  parsePlatformSections,
  getPlatformDisplayName,
  getPlatformShareUrl,
  PLATFORM_CONFIGS,
  PLATFORM_MAPPINGS,
} from '@gruenerator/shared';

// Share content interface
interface ShareContentOptions {
  title?: string;
  text?: string;
  url?: string;
}

/**
 * Check if Web Share API is available
 */
export const canShare = (): boolean => {
  return typeof navigator !== 'undefined' && navigator.share !== undefined;
};

/**
 * Share content using Web Share API
 */
export const shareContent = async ({ title, text, url }: ShareContentOptions): Promise<boolean> => {
  if (!canShare()) {
    throw new Error('Web Share API not supported');
  }

  try {
    await navigator.share({
      title,
      text,
      url,
    });
    return true;
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return false;
    }
    throw error;
  }
};

/**
 * Copy text to clipboard
 */
export const copyToClipboard = async (text: string): Promise<boolean> => {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }

  // Fallback for older browsers
  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.style.position = 'fixed';
  textArea.style.left = '-9999px';
  document.body.appendChild(textArea);
  textArea.select();

  try {
    document.execCommand('copy');
    return true;
  } finally {
    document.body.removeChild(textArea);
  }
};
