import '../features/image-studio/canvasHost';
import { MasterCanvasEditor } from '@gruenerator/canvas-editor';
import { useState, useEffect, useCallback } from 'react';

import { WebCanvasEditorProvider } from '../features/image-studio/WebCanvasEditorProvider';
import { useAuthStore } from '../stores/authStore';

interface MobileEditorData {
  type: string;
  formData: Record<string, unknown>;
  modifications: Record<string, unknown> | null;
  generatedImageBase64?: string; // The previously generated image (used for reconstruction or reference)
  sourceImageBase64?: string; // The raw source image for editing (e.g., uploaded background)
  authToken?: string;
  /**
   * Share token of an existing gallery record being re-edited. When the
   * native app launches the editor for an item from the user's gallery,
   * pass the token here so reloads update the existing record instead of
   * creating a new draft. Omitted for fresh canvases.
   */
  shareToken?: string | null;
}

export default function MobileEditorPage() {
  const [data, setData] = useState<MobileEditorData | null>(null);
  const showPageElements = useAuthStore((s) => s.user?.show_page_elements ?? false);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      try {
        const message = (typeof event.data === 'string' ? JSON.parse(event.data) : event.data) as {
          type?: string;
          payload?: MobileEditorData;
        };

        if (message.type === 'INIT_DATA') {
          const payload = message.payload as MobileEditorData;

          // Auth token is available in payload.authToken if needed for API requests
          // It can be used via apiClient or other HTTP methods

          setData(payload);
          setIsReady(true);
        }
      } catch (err) {
        console.error('[MobileEditorPage] Failed to parse message', err);
      }
    };

    window.addEventListener('message', handleMessage);
    document.addEventListener('message', handleMessage as EventListener);

    const readyMessage = JSON.stringify({ type: 'EDITOR_READY' });
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(readyMessage);
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      document.removeEventListener('message', handleMessage as EventListener);
    };
  }, []);

  const handleExport = useCallback((base64: string) => {
    const message = JSON.stringify({
      type: 'SAVE_IMAGE',
      payload: { image: base64 },
    });
    window.ReactNativeWebView?.postMessage(message);
  }, []);

  const handleCancel = useCallback(() => {
    const message = JSON.stringify({ type: 'CANCEL' });
    window.ReactNativeWebView?.postMessage(message);
  }, []);

  if (!isReady || !data) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: '100vh',
          backgroundColor: 'var(--background-color)',
        }}
      >
        Lade Editor...
      </div>
    );
  }

  const initialState = {
    ...data.formData,
    ...(data.modifications || {}),
  };

  return (
    <WebCanvasEditorProvider allowStickerCreator={false} allowVorlagen={false}>
      <MasterCanvasEditor
        showPageElements={showPageElements}
        type={data.type}
        initialState={initialState}
        imageSrc={data.sourceImageBase64} // Pass the raw source image for editing
        onExport={handleExport}
        onCancel={handleCancel}
        initialShareToken={data.shareToken}
      />
    </WebCanvasEditorProvider>
  );
}

// Add types for window
declare global {
  interface Window {
    ReactNativeWebView?: {
      postMessage: (message: string) => void;
    };
  }
}
