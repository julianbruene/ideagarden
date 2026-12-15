import { REEL_W, REEL_H, IG_SAFE } from '@/lib/reelCanvas'

// A schematic of where Instagram puts its UI over a reel, laid over the
// preview only (never recorded). Plain shapes, no Instagram artwork.
const ZONE = 'rgba(230,115,78,0.16)'   // garden coral, light
const EDGE = 'rgba(230,115,78,0.9)'
const UI = 'rgba(27,26,23,0.55)'      // stand-ins for Instagram's white UI, dark so they show on paper too

export default function InstagramOverlay() {
  const { top, bottom, bottomStrict, right, rightFrom } = IG_SAFE
  const W = REEL_W, H = REEL_H
  const rx = W - right
  const iconX = W - 78
  const icons = [0, 1, 2, 3].map((k) => rightFrom + 70 + k * 130)
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${W} ${H}`}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ filter: 'drop-shadow(0 0 2px rgba(255,255,255,0.6))' }}
    >
      {/* Covered zones */}
      <rect x={0} y={0} width={W} height={top} fill={ZONE} />
      <rect x={0} y={H - bottom} width={W} height={bottom} fill={ZONE} />
      <rect x={rx} y={rightFrom} width={right} height={H - bottom - rightFrom} fill={ZONE} />
      <path
        d={`M0 ${top} H${W} M0 ${H - bottom} H${rx} V${rightFrom} H${W}`}
        stroke={EDGE} strokeWidth={3} strokeDasharray="14 10" fill="none"
      />
      {/* Stricter line: ads and expanded captions reach up to here */}
      <line x1={0} x2={rx} y1={H - bottomStrict} y2={H - bottomStrict} stroke={EDGE} strokeWidth={2} strokeDasharray="4 10" opacity={0.7} />
      <text x={24} y={H - bottomStrict - 14} fontSize={26} fill={EDGE} fontFamily="system-ui, sans-serif">
        lange Caption / Anzeigen
      </text>

      {/* Top bar: title and camera button */}
      <rect x={44} y={96} width={150} height={34} rx={8} fill={UI} />
      <circle cx={W - 72} cy={113} r={30} fill="none" stroke={UI} strokeWidth={6} />

      {/* Right column: like, comment, share, more + counts, audio tile */}
      {icons.map((y) => (
        <g key={y}>
          <circle cx={iconX} cy={y} r={36} fill={UI} />
          <rect x={iconX - 30} y={y + 52} width={60} height={18} rx={9} fill={UI} />
        </g>
      ))}
      <rect x={iconX - 34} y={icons[3] + 100} width={68} height={68} rx={12} fill={UI} />

      {/* Bottom: avatar, name, follow, caption, audio line */}
      <circle cx={84} cy={H - bottom + 70} r={40} fill={UI} />
      <rect x={140} y={H - bottom + 52} width={220} height={34} rx={8} fill={UI} />
      <rect x={380} y={H - bottom + 46} width={130} height={46} rx={12} fill="none" stroke={UI} strokeWidth={5} />
      <rect x={44} y={H - bottom + 140} width={620} height={26} rx={8} fill={UI} />
      <rect x={44} y={H - bottom + 186} width={440} height={26} rx={8} fill={UI} />
      <rect x={44} y={H - bottom + 250} width={360} height={24} rx={8} fill={UI} />
    </svg>
  )
}
