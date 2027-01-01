import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export type PreviewDevice = 'phone' | 'tablet' | 'desktop';

/**
 * Each device's screen in CSS pixels: the site inside lays out for this width (375 shows its
 * mobile layout), plus the frame around it.
 */
const DEVICES: Record<PreviewDevice, { width: number; height: number; frame: number }> = {
  phone: { width: 375, height: 780, frame: 10 },
  tablet: { width: 768, height: 1024, frame: 14 },
  desktop: { width: 1280, height: 800, frame: 0 },
};

/** The browser bar on top of the desktop frame. */
const BAR = 32;

export const DEVICE_LABELS: Record<PreviewDevice, string> = {
  phone: 'Handy',
  tablet: 'Tablet',
  desktop: 'PC',
};

/**
 * The page on a device. The device keeps its real size inside and is scaled to the room it
 * gets, so the site always lays out for the device's width however small the panel is.
 */
export function DeviceFrame({
  device = 'phone',
  address = null,
  children,
}: {
  device?: PreviewDevice;
  /** The page's address, shown in the phone's address bar (without the scheme). */
  address?: string | null;
  children: ReactNode;
}) {
  const room = useRef<HTMLDivElement>(null);
  const [roomSize, setRoomSize] = useState<{ w: number; h: number } | null>(null);
  const spec = DEVICES[device];
  const outerW = spec.width + 2 * spec.frame;
  const outerH = spec.height + 2 * spec.frame + (device === 'desktop' ? BAR : 0);

  useLayoutEffect(() => {
    const el = room.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (w > 0 && h > 0) setRoomSize({ w, h });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = roomSize ? Math.min(1, roomSize.w / outerW, roomSize.h / outerH) : 1;

  return (
    <div ref={room} className="flex min-h-0 w-full min-w-0 flex-1 items-center justify-center">
      <div
        className="site-create__device-box"
        style={{ width: outerW * scale, height: outerH * scale }}
      >
        <div
          className={`site-create__device site-create__device--${device}`}
          style={{
            width: outerW,
            height: outerH,
            padding: spec.frame,
            transform: `scale(${scale})`,
          }}
        >
          {device === 'desktop' && (
            <div className="site-create__bar" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          )}
          <div className="site-create__screen">
            {device === 'phone' ? (
              <>
                <PhoneChrome address={address} />
                <div className="site-create__page">{children}</div>
                <span className="site-create__home" aria-hidden="true" />
              </>
            ) : (
              children
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The top of a phone as people know it: the status bar (time, island, signal, wifi, battery) and
 * the browser's address bar, so the page reads as a website on a phone, not as a picture.
 */
function PhoneChrome({ address }: { address: string | null }) {
  return (
    <div className="site-create__chrome" aria-hidden="true">
      <div className="site-create__status">
        <span>9:41</span>
        <span className="site-create__island" />
        <span className="site-create__status-icons">
          <svg width="18" height="12" viewBox="0 0 18 12">
            <rect x="0" y="8" width="3" height="4" rx="1" />
            <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
            <rect x="10" y="3" width="3" height="9" rx="1" />
            <rect x="15" y="0" width="3" height="12" rx="1" />
          </svg>
          <svg width="16" height="12" viewBox="0 0 16 12">
            <path d="M8 2.2c2.4 0 4.6.9 6.3 2.5l1.2-1.3A10.6 10.6 0 0 0 8 .4 10.6 10.6 0 0 0 .5 3.4l1.2 1.3A9 9 0 0 1 8 2.2Z" />
            <path d="M8 5.7c1.5 0 2.8.5 3.9 1.5l1.2-1.3A7.4 7.4 0 0 0 8 3.9 7.4 7.4 0 0 0 2.9 5.9l1.2 1.3A5.7 5.7 0 0 1 8 5.7Z" />
            <path d="M8 9.1c.6 0 1.1.2 1.5.6L8 11.4 6.5 9.7c.4-.4.9-.6 1.5-.6Z" />
          </svg>
          <svg width="27" height="13" viewBox="0 0 27 13">
            <rect
              x="0.5"
              y="0.5"
              width="23"
              height="12"
              rx="3.5"
              fill="none"
              stroke="currentColor"
              strokeOpacity=".4"
            />
            <rect x="2" y="2" width="17" height="9" rx="2" />
            <path d="M25 4.5v4a2 2 0 0 0 0-4Z" fillOpacity=".4" />
          </svg>
        </span>
      </div>
      <div className="site-create__address">
        <svg width="10" height="12" viewBox="0 0 10 12">
          <path d="M2 5V3.5a3 3 0 0 1 6 0V5h.5A1.5 1.5 0 0 1 10 6.5v4A1.5 1.5 0 0 1 8.5 12h-7A1.5 1.5 0 0 1 0 10.5v-4A1.5 1.5 0 0 1 1.5 5H2Zm1.3 0h3.4V3.5a1.7 1.7 0 0 0-3.4 0V5Z" />
        </svg>
        <span>{address ?? 'grsites.de'}</span>
      </div>
    </div>
  );
}
