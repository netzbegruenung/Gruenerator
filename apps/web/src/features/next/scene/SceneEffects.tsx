/** Smoke, light trails, shock wave, petals and the ship far away. Invisible until `flight.ts` plays them. */
export function SceneEffects() {
  return (
    <div className="next-fx" aria-hidden="true">
      {Array.from({ length: 16 }, (_, i) => (
        <i key={`ship-${i}`} className="next-puff next-puff-ship" />
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <i key={`bike-${i}`} className="next-puff next-puff-bike" />
      ))}
      {Array.from({ length: 7 }, (_, i) => (
        <i key={i} className="next-streak" />
      ))}
      <i className="next-ring" />
      {Array.from({ length: 12 }, (_, i) => (
        <i key={i} className="next-petal" />
      ))}
      <svg className="next-mini" viewBox="0 0 96 24" width="72" height="18">
        <path d="M58 12H96" stroke="#ffe14d" strokeWidth="3" strokeLinecap="round" opacity=".7" />
        <path d="M44 5L54 0V8M44 19L54 24V16" fill="#7d828d" />
        <path d="M2 13Q14 4 34 4H54Q60 6 60 12T54 20H34Q12 20 2 13Z" fill="#F5F1E9" />
        <path d="M3 14H60Q59 20 54 20H34Q14 20 3 14Z" fill="#5F8575" />
        <path d="M26 4Q34 -3 44 4Z" fill="#8AC9B0" />
      </svg>
    </div>
  );
}
