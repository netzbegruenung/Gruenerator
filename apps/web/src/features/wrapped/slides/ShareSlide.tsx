import { useEffect, useRef, useState } from 'react';

import { downloadShareImage, renderShareImageWhenReady, shareImage } from '../share/share-canvas';
import { type ShareCard } from '../share/share-kit';

import { Display, Lead, Stage } from './parts';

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

export interface ShareChoice {
  card: ShareCard;
  filename: string;
  /** Names the card in the switch when there is more than one. */
  label: string;
}

/**
 * One card at a time: two stacked previews do not fit a phone screen and slid
 * under the navigation. With several cards a switch picks one; the last card
 * (the personal one, when there is one) is shown first.
 */
export function ShareSlide({ title, cards }: { title: string; cards: ShareChoice[] }) {
  const [picked, setPicked] = useState(cards.length - 1);
  const current = cards[Math.min(picked, cards.length - 1)];
  if (!current) return null;
  return (
    <Stage
      art={
        <div className="wr-share">
          <CardPreview key={current.filename} card={current.card} filename={current.filename} />
        </div>
      }
    >
      <Display>{title}</Display>
      <Lead>Speichere das Bild oder teile es direkt.</Lead>
      {cards.length > 1 && (
        <div className="wr-switch" role="group" aria-label="Welches Bild?">
          {cards.map((choice, index) => (
            <button
              key={choice.filename}
              type="button"
              className="wr-switch__option"
              aria-pressed={index === picked}
              onClick={() => setPicked(index)}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
    </Stage>
  );
}
