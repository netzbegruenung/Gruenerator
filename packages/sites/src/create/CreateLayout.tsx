import { useEffect, useState, type ReactNode } from 'react';
import { FiX } from 'react-icons/fi';

import '../styles/components/create-chat.css';

import { DEVICE_LABELS, DeviceFrame, type PreviewDevice } from './DeviceFrame';

/**
 * Whether an on-screen keyboard covers part of the window: the visible viewport is then
 * clearly shorter than the layout. Focus alone does not tell (the composer takes it on load).
 */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const check = () => setOpen(vv.height < window.innerHeight * 0.8);
    check();
    vv.addEventListener('resize', check);
    return () => vv.removeEventListener('resize', check);
  }, []);
  return open;
}

/**
 * The creator's room: the conversation beside a device with the page. Wide: chat left, phone
 * right. Narrow (mobile first): both on one screen, the phone on top and the chat below; while
 * typing, or with the whole chat opened, the phone shrinks to a strip. Once the page is done the
 * chat steps aside, the page gets the whole room and can be seen on phone, tablet or desktop.
 */
export function CreateLayout({
  conversation,
  page,
  done,
  onOpenEditor,
  onBack,
  below = null,
  talking = true,
}: {
  conversation: ReactNode;
  page: ReactNode;
  done: boolean;
  onOpenEditor: () => void;
  onBack?: (() => void) | undefined;
  /** Under the device while the page is not done yet (Ja/Nein of a question). */
  below?: ReactNode;
  /** The conversation has started: only then the narrow screen offers the whole chat. */
  talking?: boolean;
}) {
  const [device, setDevice] = useState<PreviewDevice>('phone');
  // Narrow screens: the phone sits above the chat; this gives the chat the room instead.
  const [chatOpen, setChatOpen] = useState(false);
  const keyboardOpen = useKeyboardOpen();
  return (
    <div className="site-create h-full">
      {onBack && (
        <header className="site-create__head">
          <button
            type="button"
            className="site-create__quiet"
            aria-label="Abbrechen"
            onClick={onBack}
          >
            <FiX className="size-[22px]" aria-hidden="true" />
          </button>
        </header>
      )}
      <div className={`flex min-h-0 flex-1 flex-col lg:flex-row ${done ? '' : 'gap-4 lg:gap-8'}`}>
        <div
          className={`site-create__chat order-2 flex min-h-0 min-w-0 flex-1 flex-col lg:order-1 lg:max-w-xl ${done ? 'site-create__chat--gone' : ''}`}
          inert={done}
        >
          {talking && (
            <button
              type="button"
              aria-expanded={chatOpen}
              className="site-create__quiet self-center text-sm lg:hidden"
              onClick={() => setChatOpen((open) => !open)}
            >
              {chatOpen ? 'Vorschau zeigen' : 'Ganzen Chat zeigen'}
            </button>
          )}
          {conversation}
        </div>
        <div
          className={`site-create__stage relative order-1 flex min-w-0 flex-col items-center gap-3 rounded-3xl bg-surface p-3 sm:p-4 lg:order-2 lg:h-auto lg:flex-1 lg:gap-4 lg:p-8 ${done ? 'site-create__stage--done flex-1' : `flex-shrink-0 ${chatOpen || keyboardOpen ? 'site-create__stage--small' : ''}`}`}
        >
          <DeviceFrame device={done ? device : 'phone'}>{page}</DeviceFrame>
          {!done && below}
          {done && (
            <div className="site-create__in flex flex-wrap items-center justify-center gap-3">
              <div
                role="radiogroup"
                aria-label="Vorschau auf"
                className="flex rounded-full bg-background p-1"
              >
                {(Object.keys(DEVICE_LABELS) as PreviewDevice[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={device === option}
                    className={`cursor-pointer rounded-full border-0 px-4 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      device === option
                        ? 'bg-foreground text-background'
                        : 'bg-transparent text-foreground hover:bg-primary/5'
                    }`}
                    onClick={() => setDevice(option)}
                  >
                    {DEVICE_LABELS[option]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="cursor-pointer rounded-full border-0 bg-primary-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-600/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                onClick={onOpenEditor}
              >
                Im Editor öffnen
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
