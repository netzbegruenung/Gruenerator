const PETALS = 12;

/**
 * The flower in the creator's head: three petals per step turn yellow. Its label names the step,
 * so the drawing itself stays out of the accessibility tree.
 */
export function Bloom({ step, of }: { step: number; of: number }) {
  const filled = Math.round((Math.min(step, of) / of) * PETALS);
  return (
    <svg
      role="img"
      aria-label={`Schritt ${Math.min(step, of)} von ${of}`}
      viewBox="0 0 100 100"
      width={72}
      height={72}
      className="block"
    >
      {Array.from({ length: PETALS }, (_, i) => (
        <ellipse
          key={i}
          className="site-create__petal"
          cx={50}
          cy={22}
          rx={8}
          ry={20}
          transform={`rotate(${i * 30} 50 50)`}
          style={{ fill: i < filled ? '#FFD21F' : 'var(--sc-leer)' }}
        />
      ))}
      <circle cx={50} cy={50} r={13} style={{ fill: 'var(--sc-kern)' }} />
    </svg>
  );
}
