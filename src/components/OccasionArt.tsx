import React from 'react';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import type { OccasionId } from '../lib/occasions';

const W = 360;
const H = 270;

/** The page continues the drawing: sky behind the words, ground behind the buttons. The
 * first sky color is dark enough for white text. */
export const OCCASION_COLORS: Record<OccasionId, { sky: [string, string]; ground: string }> = {
  'new-year': { sky: ['#0c1233', '#3a3f8f'], ground: '#0f1640' },
  ramadan: { sky: ['#10183f', '#5a3f7a'], ground: '#17173f' },
  'eid-fitr': { sky: ['#125f5c', '#f3c98b'], ground: '#c98a4e' },
  'eid-adha': { sky: ['#2a688f', '#f6d9a6'], ground: '#cf9450' },
  'founding-day': { sky: ['#8f4a24', '#f3cf96'], ground: '#8a4f2a' },
  'national-day': { sky: ['#0a5c36', '#49a56f'], ground: '#053a22' },
};

function Stars({ points }: { points: [number, number, number][] }) {
  return (
    <>
      {points.map(([cx, cy, r]) => (
        <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="#fff" opacity={0.85} />
      ))}
    </>
  );
}

const NIGHT: [number, number, number][] = [
  [24, 60, 1.2], [58, 34, 1.6], [96, 78, 1], [140, 28, 1.3], [186, 58, 1], [222, 24, 1.5], [262, 72, 1.1], [300, 36, 1.4], [338, 84, 1.2], [346, 22, 1], [16, 108, 1],
];

function Firework({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  const rays = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);
  return (
    <G>
      {rays.map((a, i) => (
        <G key={i}>
          <Line
            x1={x + Math.cos(a) * r * 0.32}
            y1={y + Math.sin(a) * r * 0.32}
            x2={x + Math.cos(a) * r * (i % 2 ? 0.78 : 1)}
            y2={y + Math.sin(a) * r * (i % 2 ? 0.78 : 1)}
            stroke={color}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          <Circle cx={x + Math.cos(a) * r * 1.16} cy={y + Math.sin(a) * r * 1.16} r={i % 2 ? 1.2 : 1.8} fill="#fff" />
        </G>
      ))}
    </G>
  );
}

function Crescent({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <Path
      d={`M${x + r * 0.5},${y - r * 0.87} A${r},${r} 0 1 0 ${x + r * 0.5},${y + r * 0.87} A${r * 0.8},${r * 0.8} 0 1 1 ${x + r * 0.5},${y - r * 0.87} Z`}
      fill="#ffe3a3"
    />
  );
}

function Lantern({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Rect x={-0.7} y={-90} width={1.4} height={92} fill="url(#cord)" />
      <Circle cx={0} cy={26} r={34} fill="#ffd27a" opacity={0.16} />
      <Path d="M-9,8 Q0,-6 9,8 Z" fill="#c98a2e" />
      <Path d="M-12,8 h24 l5,22 l-8,14 h-18 l-8,-14 Z" fill="#ffcf70" stroke="#c98a2e" strokeWidth={2} />
      <Path d="M-5,8 L-7,44 M5,8 L7,44 M-17,30 h34" stroke="#c98a2e" strokeWidth={1.6} />
      <Rect x={-7} y={44} width={14} height={4} rx={2} fill="#c98a2e" />
    </G>
  );
}

function Palm({ x, y, scale = 1, color = '#1c7a49' }: { x: number; y: number; scale?: number; color?: string }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Path d="M-4,0 Q0,-50 -2,-92 L5,-92 Q6,-46 7,0 Z" fill="#7b5233" />
      {[-68, -38, -8, 22, 52, 160, 190, 215].map((a) => (
        <Path key={a} d="M0,0 Q26,-16 50,8 Q24,0 0,5 Z" fill={color} transform={`translate(1 -92) rotate(${a})`} />
      ))}
    </G>
  );
}

function Balloon({ x, y, color, toX, toY }: { x: number; y: number; color: string; toX: number; toY: number }) {
  return (
    <G>
      <Path d={`M${x},${y + 19} Q${x + 4},${(y + toY) / 2} ${toX},${toY}`} stroke="#fff" strokeWidth={1.2} fill="none" opacity={0.9} />
      <Ellipse cx={x} cy={y} rx={15} ry={18} fill={color} />
      <Path d={`M${x - 3},${y + 21} h6 l-3,-4 Z`} fill={color} />
      <Ellipse cx={x - 5} cy={y - 7} rx={3} ry={5} fill="#fff" opacity={0.45} />
    </G>
  );
}

function Riyadh({ color, windows }: { color: string; windows: string }) {
  const lit: [number, number][] = [[26, 172], [34, 184], [60, 160], [68, 176], [60, 192], [246, 168], [254, 182], [246, 196], [284, 186], [292, 200], [330, 176], [338, 190]];
  return (
    <G>
      <Path
        d="M0,235 V178 h18 v-16 h26 v26 h8 v-42 h26 v40 h12 v-22 h20 v32 h8 L128,96 Q133,70 146,64 L146,84 Q138,92 146,102 Q154,92 146,84 L146,64 Q159,70 164,96 L174,196 h10 v-34 h22 v22 h12 L228,120 L232,96 L236,120 L240,150 h22 v26 h14 v-6 h26 v16 h18 v-26 h28 v14 h12 V235 Z"
        fill={color}
      />
      <Circle cx={232} cy={116} r={5} fill={windows} />
      {lit.map(([cx, cy]) => (
        <Rect key={`${cx}-${cy}`} x={cx} y={cy} width={4} height={5} rx={1} fill={windows} opacity={0.9} />
      ))}
    </G>
  );
}

function NewYear() {
  return (
    <>
      <Stars points={NIGHT} />
      <Firework x={74} y={84} r={34} color="#ffcf70" />
      <Firework x={196} y={58} r={26} color="#83b0ff" />
      <Firework x={290} y={92} r={36} color="#ff8f7a" />
      <Riyadh color="#1b2358" windows="#ffd98a" />
      <Path d="M0,228 Q180,208 360,228 V270 H0 Z" fill="#0f1640" />
    </>
  );
}

function Ramadan() {
  return (
    <>
      <Stars points={NIGHT} />
      <Crescent x={92} y={86} r={30} />
      <Path d="M20,235 V150 l5,-18 l5,18 V235 Z M330,235 V150 l5,-18 l5,18 V235 Z" fill="#2a2a60" />
      <Path d="M58,235 V196 Q58,152 96,140 L98,128 L100,140 Q138,152 138,196 V235 Z M222,235 V200 Q222,164 256,154 L258,143 L260,154 Q294,164 294,200 V235 Z" fill="#2a2a60" />
      <Path d="M88,235 v-24 q10,-14 20,0 v24 Z M248,235 v-22 q10,-13 20,0 v22 Z" fill="#ffd98a" opacity={0.85} />
      <Defs>
        {/* The cords fade in, since they hang from nothing. */}
        <LinearGradient id="cord" gradientUnits="userSpaceOnUse" x1={0} y1={-90} x2={0} y2={0}>
          <Stop offset="0" stopColor="#d9a24a" stopOpacity={0} />
          <Stop offset="1" stopColor="#d9a24a" stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Lantern x={236} y={54} />
      <Lantern x={300} y={88} scale={0.8} />
      <Lantern x={176} y={30} scale={0.65} />
      <Path d="M0,230 Q180,212 360,230 V270 H0 Z" fill="#17173f" />
    </>
  );
}

function EidFitr() {
  return (
    <>
      <Circle cx={296} cy={78} r={30} fill="#ffe7b3" opacity={0.9} />
      <Path d="M0,58 Q90,92 180,62 T360,60" stroke="#fff" strokeWidth={1.5} fill="none" opacity={0.8} />
      {[[30, 67, '#d0433a'], [66, 76, '#ffcf70'], [102, 77, '#0151e3'], [138, 72, '#fff'], [220, 53, '#d0433a'], [256, 51, '#0151e3'], [330, 60, '#ffcf70']].map(([cx, cy, c]) => (
        <Polygon key={String(cx)} points={`${Number(cx) - 8},${cy} ${Number(cx) + 8},${cy} ${cx},${Number(cy) + 15}`} fill={String(c)} />
      ))}
      <Path d="M0,235 V168 h34 v-14 h40 v24 h30 v-16 h22 V235 Z M236,235 V172 h26 v-20 h44 v18 h54 V235 Z" fill="#e0a566" />
      <Path d="M12,235 v-26 q9,-12 18,0 v26 Z M52,196 h10 v14 h-10 Z M276,235 v-30 q10,-13 20,0 v30 Z M322,190 h12 v14 h-12 Z" fill="#a8683c" />
      <Palm x={332} y={236} scale={0.95} />
      <Path d="M0,230 Q180,214 360,230 V270 H0 Z" fill="#c98a4e" />
      <Balloon x={150} y={118} color="#d0433a" toX={176} toY={222} />
      <Balloon x={204} y={114} color="#0151e3" toX={176} toY={222} />
      <Balloon x={177} y={92} color="#ffcf70" toX={176} toY={222} />
      <Rect x={158} y={222} width={36} height={26} rx={3} fill="#0a5c5a" />
      <Path d="M176,222 V248 M158,232 H194" stroke="#ffcf70" strokeWidth={4} />
    </>
  );
}

function EidAdha() {
  return (
    <>
      <Circle cx={92} cy={78} r={28} fill="#fff1c9" />
      <Path d="M206,64 q12,-16 28,-6 q18,-10 28,8 h-60 Z M132,40 q8,-11 20,-4 q12,-7 20,6 h-42 Z" fill="#fff" opacity={0.75} />
      <Path d="M0,190 Q70,140 150,184 T360,168 V270 H0 Z" fill="#e3b06d" />
      <Path d="M130,232 L170,150 L212,174 L254,148 L300,232 Z" fill="#2f2723" />
      <Path d="M144,204 L284,204 M152,187 L275,187" stroke="#d0433a" strokeWidth={4} />
      <Path d="M190,232 L212,176 L234,232 Z" fill="#7d3b2c" />
      <Palm x={78} y={230} scale={1.05} />
      <Palm x={312} y={232} scale={0.75} />
      <Path d="M0,224 Q180,204 360,226 V270 H0 Z" fill="#cf9450" />
    </>
  );
}

function FoundingDay() {
  const crown = (x: number, y: number, n: number) =>
    Array.from({ length: n }, (_, i) => <Polygon key={`${x}-${i}`} points={`${x + i * 12},${y} ${x + i * 12 + 12},${y} ${x + i * 12 + 6},${y - 9}`} fill="#a9683a" />);
  const holes = (x: number, y: number, n: number) =>
    Array.from({ length: n }, (_, i) => <Polygon key={`h${x}-${y}-${i}`} points={`${x + i * 13},${y + 8} ${x + i * 13 + 8},${y + 8} ${x + i * 13 + 4},${y}`} fill="#6e3d20" />);
  return (
    <>
      <Circle cx={180} cy={104} r={44} fill="#ffe7b3" opacity={0.75} />
      <Path d="M0,236 V150 h72 v32 h36 v54 Z M252,236 V176 h36 v-46 h72 v106 Z" fill="#a9683a" />
      {crown(0, 150, 6)}
      {crown(72, 182, 3)}
      {crown(252, 176, 3)}
      {crown(288, 130, 6)}
      {holes(10, 166, 4)}
      {holes(10, 184, 4)}
      {holes(298, 146, 4)}
      {holes(298, 164, 4)}
      <Path d="M20,236 v-28 h26 v28 Z M312,236 v-32 h26 v32 Z" fill="#6e3d20" />
      <Palm x={112} y={236} scale={1.05} color="#3f6b3a" />
      <Palm x={250} y={236} scale={0.85} color="#3f6b3a" />
      <Path d="M0,230 Q180,214 360,230 V270 H0 Z" fill="#8a4f2a" />
    </>
  );
}

function NationalDay() {
  return (
    <>
      <Stars points={NIGHT} />
      <Firework x={64} y={86} r={30} color="#ffffff" />
      <Firework x={300} y={74} r={34} color="#c9f2d8" />
      <Riyadh color="#07472a" windows="#d8ffe6" />
      <Path d="M0,230 Q180,212 360,230 V270 H0 Z" fill="#053a22" />
      <Path d="M170,236 V92" stroke="#f0e2c0" strokeWidth={3.4} strokeLinecap="round" />
      <Path d="M172,94 Q196,81 218,94 T264,94 V134 Q242,147 218,134 T172,134 Z" fill="#12a35c" stroke="#fff" strokeWidth={1.6} />
    </>
  );
}

const SCENES: Record<OccasionId, () => React.JSX.Element> = {
  'new-year': NewYear,
  ramadan: Ramadan,
  'eid-fitr': EidFitr,
  'eid-adha': EidAdha,
  'founding-day': FoundingDay,
  'national-day': NationalDay,
};

/**
 * The drawing on an occasion's page: a skyline, a tent, lanterns. No people in
 * it, by the owner's choice. It fills the space it's given and stands on its
 * bottom edge. Every scene keeps what matters between x = 30 and 330, because a
 * tall space cuts the sides.
 */
export default function OccasionArt({ id, width, height }: { id: OccasionId; width: number; height: number }) {
  const Scene = SCENES[id];
  const w = Math.min(W, Math.max(300, (250 * width) / height));
  const h = (w * height) / width;
  return (
    <Svg width={width} height={height} viewBox={`${(W - w) / 2} ${H - h} ${w} ${h}`}>
      <Scene />
    </Svg>
  );
}
