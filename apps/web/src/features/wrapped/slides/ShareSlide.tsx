import { useEffect, useRef } from 'react';

import { downloadShareImage, renderShareImageWhenReady, shareImage } from '../share/share-canvas';
import { type ShareCard } from '../share/share-kit';

import { Display, Lead } from './parts';

function CardPreview({ card, filename }: { card: ShareCard; filename: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (canvasRef.current) renderShareImageWhenReady(canvasRef.current, card);
  }, [card]);

  return (
    <div className="wr-share__card">
      <canvas
        ref={canvasRef}
        className="wr-share__canvas"
        role="img"
        aria-label={`${card.headline}: ${card.stats.map((s) => `${s.value} ${s.label}`).join(', ')}`}
      />
      <div className="wr-share__actions">
        <button
          type="button"
          className="wr-button"
          onClick={() => canvasRef.current && downloadShareImage(canvasRef.current, filename)}
        >
          Bild speichern
        </button>
        {canShare && (
          <button
            type="button"
            className="wr-button wr-button--ghost"
            onClick={() =>
              canvasRef.current &&
              void shareImage(canvasRef.current, card.headline, filename, window.location.origin)
            }
          >
            Teilen
          </button>
        )}
      </div>
    </div>
  );
}

export function ShareSlide({ cards }: { cards: { card: ShareCard; filename: string }[] }) {
  return (
    <>
      <Display>Zum Teilen</Display>
      <Lead>Speichere das Bild oder teile es direkt.</Lead>
      <div className="wr-share">
        {cards.map(({ card, filename }) => (
          <CardPreview key={filename} card={card} filename={filename} />
        ))}
      </div>
    </>
  );
}
