import { useEffect } from 'react';

import useGeneratedTextStore from '../../stores/core/generatedTextStore';

import {
  extractPlainText as extractPlainTextJs,
  extractHTMLContent as extractHTMLContentJs,
} from './contentExtractor';

// Type assertions for JS functions that return Promises
const extractPlainText = extractPlainTextJs as unknown as (content: unknown) => Promise<string>;
const extractHTMLContent = extractHTMLContentJs as unknown as (content: unknown) => Promise<string>;

// Hook to dynamically adjust text size based on length
// export const useDynamicTextSize = (text, baseSize = 1.2, minSize = 0.8, thresholds = [1000, 2000]) => {
//   const [textSize, setTextSize] = useState(`${baseSize}em`);

//   useEffect(() => {
//     if (text === undefined || text === null) {
//       console.log('Warning: text is undefined or null in useDynamicTextSize');
//       return;
//     }

//     let newSize = baseSize;
//     if (text.length > thresholds[1]) {
//       newSize = minSize;
//     } else if (text.length > thresholds[0]) {
//       newSize = (baseSize - 0.2).toFixed(1);
//     }
//     setTextSize(`${newSize}em`);
//   }, [text, baseSize, minSize, thresholds]);

//   return textSize;
// };

export const useScrollRestoration = (): void => {
  useEffect(() => {
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
  }, []);
};

// Type for callback functions
type SuccessCallback = () => void;
type ErrorCallback = (error: unknown) => void;

export const copyFormattedContent = async (
  contentOrOnSuccess?: string | SuccessCallback,
  onSuccessOrOnError?: SuccessCallback | ErrorCallback,
  onError?: ErrorCallback
): Promise<void> => {
  // Handle backward compatibility: if first param is a function, use old signature
  let content: string;
  let onSuccess: SuccessCallback | undefined;
  let onErrorCallback: ErrorCallback | undefined;

  if (typeof contentOrOnSuccess === 'function') {
    // Old signature: copyFormattedContent(onSuccess, onError)
    onSuccess = contentOrOnSuccess;
    onErrorCallback = onSuccessOrOnError as ErrorCallback | undefined;
    const store = useGeneratedTextStore.getState();
    // Get the first available generated text for backward compatibility
    const textKeys = Object.keys(store.generatedTexts);
    const storedContent = textKeys.length > 0 ? store.getGeneratedText(textKeys[0]) : '';
    // StoredContent can be string or object, convert to string if needed
    content = typeof storedContent === 'string' ? storedContent : JSON.stringify(storedContent);
  } else {
    // New signature: copyFormattedContent(content, onSuccess, onError)
    content = contentOrOnSuccess ?? '';
    onSuccess = onSuccessOrOnError as SuccessCallback | undefined;
    onErrorCallback = onError;
  }

  try {
    // Use the centralized content extractor for consistent output
    const plainText = await extractPlainText(content);

    // For rich clipboard support, try to write both HTML and plain text
    if (navigator.clipboard && navigator.clipboard.write) {
      try {
        // Get HTML version using existing export structure
        const htmlContent = await extractHTMLContent(content);

        // Create clipboard items with both formats
        const clipboardItems = [
          new ClipboardItem({
            'text/html': new Blob([htmlContent], { type: 'text/html' }),
            'text/plain': new Blob([plainText], { type: 'text/plain' }),
          }),
        ];

        await navigator.clipboard.write(clipboardItems);
      } catch (richCopyError) {
        // Fallback to plain text if rich copy fails
        await navigator.clipboard.writeText(plainText);
      }
    } else {
      // Fallback for older browsers
      await navigator.clipboard.writeText(plainText);
    }

    if (onSuccess) {
      onSuccess();
    }
  } catch (err) {
    console.error('Fehler beim Kopieren:', err);
    if (onErrorCallback) {
      onErrorCallback(err);
    }
  }
};
