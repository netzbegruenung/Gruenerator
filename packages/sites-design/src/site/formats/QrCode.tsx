/** @jsxRuntime automatic @jsxImportSource react */
import { QRCodeSVG } from 'qrcode.react';

/** An inline SVG with four modules of margin, in the text colour on whatever light ground holds it. */
export function QrCode({
  url,
  label,
  className = '',
}: {
  url: string;
  label: string;
  className?: string;
}) {
  return (
    <QRCodeSVG
      value={url}
      level="M"
      marginSize={4}
      bgColor="transparent"
      fgColor="currentColor"
      aria-label={label}
      className={`site:aspect-square site:h-auto site:shrink-0 site:text-ink ${className}`}
    />
  );
}
