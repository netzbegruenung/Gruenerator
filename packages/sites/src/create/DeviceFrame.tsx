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
  children,
}: {
  device?: PreviewDevice;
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
          <div className="site-create__screen">{children}</div>
        </div>
      </div>
    </div>
  );
}
