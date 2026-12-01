const FLAKES = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  left: `${(i * 8.5 + 3) % 96}%`,
  size: 5 + (i % 3) * 2,
  duration: `${15 + (i % 4) * 3}s`,
  delay: `${-(i * 2.1) % 14}s`,
}));

export function SnowfallOverlay() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      {FLAKES.map((flake) => (
        <span
          key={flake.id}
          className="snowflake absolute -top-4 rounded-full bg-amber-400/25 ring-1 ring-white/60"
          style={{
            left: flake.left,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
          }}
        />
      ))}
    </div>
  );
}
