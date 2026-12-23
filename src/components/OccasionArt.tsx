import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import type { OccasionId } from '../lib/occasions';

const W = 360;
const H = 270;

const SKIN = '#d9a07a';
const THOBE = '#fbfaf6';
const THOBE_SHADE = '#dcd8cf';
const HAIR = '#2b1c16';

const SKY: Record<OccasionId, [string, string]> = {
  'new-year': ['#0c1233', '#3a3f8f'],
  ramadan: ['#10183f', '#5a3f7a'],
  'eid-fitr': ['#1f8a86', '#f3c98b'],
  'eid-adha': ['#5aa9d6', '#f6d9a6'],
  'founding-day': ['#c9743f', '#f3cf96'],
  'national-day': ['#0a5c36', '#49a56f'],
};

type Pose = 'wave' | 'coffee' | 'case' | 'down';

/** A man in a thobe, shemagh and agal. (x, y) is between his feet. */
function Man({ x, y, scale = 1, pose, id, white }: { x: number; y: number; scale?: number; pose: Pose; id: string; white?: boolean }) {
  const drape =
    'M0,-151 C-17,-151 -21,-138 -20,-126 C-20,-112 -27,-100 -30,-86 C-20,-82 -12,-86 -9,-96 C-15,-106 -15,-122 -11,-131 C-4,-136 4,-136 11,-131 C15,-122 15,-106 9,-96 C12,-86 20,-82 30,-86 C27,-100 20,-112 20,-126 C21,-138 17,-151 0,-151 Z';
  const lines = [];
  for (let i = -110; i <= 110; i += 5) {
    lines.push(<Line key={`a${i}`} x1={i} y1={-155} x2={i + 80} y2={-75} stroke="#c22f33" strokeWidth={1.5} />);
    lines.push(<Line key={`b${i}`} x1={i} y1={-155} x2={i - 80} y2={-75} stroke="#c22f33" strokeWidth={1.5} />);
  }
  const arm = (d: string) => (
    <>
      <Path d={d} stroke={THOBE_SHADE} strokeWidth={15} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d={d} stroke={THOBE} strokeWidth={12.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  );
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Ellipse cx={0} cy={1} rx={44} ry={6} fill="#000" opacity={0.18} />
      <Path d="M-16,-3 q-9,0 -9,5 h17 v-5 Z M16,-3 q9,0 9,5 h-17 v-5 Z" fill="#6b4226" />
      {pose === 'case' ? (
        <G transform="translate(46 0)">
          <Path d="M-8,-46 v-22 h16 v22" stroke="#7a8296" strokeWidth={3} fill="none" />
          <Rect x={-17} y={-48} width={34} height={46} rx={6} fill="#0151e3" />
          <Path d="M-8,-42 v34 M0,-42 v34 M8,-42 v34" stroke="#3f7ff0" strokeWidth={2.5} strokeLinecap="round" />
          <Circle cx={-10} cy={0} r={3} fill="#2a2f3f" />
          <Circle cx={10} cy={0} r={3} fill="#2a2f3f" />
        </G>
      ) : null}
      {pose !== 'wave' ? arm('M-23,-84 L-31,-60 L-30,-42') : arm('M-23,-84 L-31,-60 L-30,-42')}
      <Circle cx={-30} cy={-34} r={5.5} fill={SKIN} />
      <Path d="M-15,-97 C-27,-95 -31,-88 -31,-78 L-36,-5 Q0,3 36,-5 L31,-78 C31,-88 27,-95 15,-97 Z" fill={THOBE} />
      <Path d="M31,-78 L36,-5 Q26,-2 15,-1 L20,-78 Z" fill={THOBE_SHADE} opacity={0.6} />
      <Path d="M0,-94 V-58" stroke={THOBE_SHADE} strokeWidth={1.6} />
      <Circle cx={0} cy={-84} r={1.4} fill="#b9b4a8" />
      <Circle cx={0} cy={-74} r={1.4} fill="#b9b4a8" />
      <Circle cx={0} cy={-64} r={1.4} fill="#b9b4a8" />
      <Rect x={9} y={-82} width={11} height={12} rx={1.5} fill="none" stroke={THOBE_SHADE} strokeWidth={1.4} />
      <Rect x={-6} y={-103} width={12} height={10} fill="#c78d68" />
      <Path d="M-9,-97 Q0,-90 9,-97 L9,-93 Q0,-87 -9,-93 Z" fill={THOBE} stroke={THOBE_SHADE} strokeWidth={1} />
      <Ellipse cx={0} cy={-118} rx={14} ry={17} fill={SKIN} />
      <Path d="M-14,-119 C-13,-98 13,-98 14,-119 C11,-112 7,-112 0,-112 C-7,-112 -11,-112 -14,-119 Z" fill={HAIR} />
      <Path d="M-4.5,-108.5 Q0,-105 4.5,-108.5 Z" fill="#fff" />
      <Circle cx={-5.4} cy={-121} r={1.7} fill={HAIR} />
      <Circle cx={5.4} cy={-121} r={1.7} fill={HAIR} />
      <Path d="M-8.5,-125.5 q3,-2 6,0 M2.5,-125.5 q3,-2 6,0" stroke={HAIR} strokeWidth={1.5} fill="none" strokeLinecap="round" />
      <Defs>
        <ClipPath id={`drape-${id}`}>
          <Path d={drape} />
        </ClipPath>
      </Defs>
      <Path d={drape} fill="#fffdf8" />
      {white ? null : <G clipPath={`url(#drape-${id})`}>{lines}</G>}
      <Path d={drape} fill="none" stroke={white ? '#d5d0c4' : '#a8282c'} strokeWidth={1} />
      <Path d="M-19.5,-135 Q0,-144 19.5,-135" stroke="#17130f" strokeWidth={4} fill="none" strokeLinecap="round" />
      <Path d="M-19.5,-140 Q0,-149 19.5,-140" stroke="#17130f" strokeWidth={3.6} fill="none" strokeLinecap="round" />
      {pose === 'wave' ? (
        <>
          {arm('M24,-86 L40,-100 L45,-122')}
          <Circle cx={46} cy={-131} r={6} fill={SKIN} />
        </>
      ) : null}
      {pose === 'case' ? (
        <>
          {arm('M24,-86 L36,-78 L44,-74')}
          <Circle cx={47} cy={-69} r={5.5} fill={SKIN} />
        </>
      ) : null}
      {pose === 'down' ? (
        <>
          {arm('M23,-84 L31,-60 L30,-42')}
          <Circle cx={30} cy={-34} r={5.5} fill={SKIN} />
        </>
      ) : null}
      {pose === 'coffee' ? (
        <>
          {arm('M24,-85 L36,-68 L49,-76')}
          <Circle cx={54} cy={-78} r={5.5} fill={SKIN} />
          <Path d="M49,-93 h12 l-3,11 h-6 Z" fill="#fff" stroke="#d9932b" strokeWidth={1.2} />
          <Path d="M52,-97 q-2,-4 1,-7 M58,-97 q-2,-4 1,-7" stroke="#fff" strokeWidth={1.4} fill="none" opacity={0.8} strokeLinecap="round" />
        </>
      ) : null}
    </G>
  );
}

/** A boy in a thobe and a white cap, holding whatever is passed in at his raised hand. */
function Boy({ x, y, scale = 1, children }: { x: number; y: number; scale?: number; children?: React.ReactNode }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Ellipse cx={0} cy={1} rx={27} ry={4.5} fill="#000" opacity={0.18} />
      <Path d="M-10,-2 q-7,0 -7,4 h12 v-4 Z M10,-2 q7,0 7,4 h-12 v-4 Z" fill="#6b4226" />
      {children}
      <Path d="M15,-54 L26,-66 L28,-78" stroke={THOBE} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Circle cx={28} cy={-84} r={4.6} fill={SKIN} />
      <Path d="M-15,-54 L-21,-40 L-20,-29" stroke={THOBE_SHADE} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Circle cx={-20} cy={-23} r={4.4} fill={SKIN} />
      <Path d="M-10,-64 C-18,-62 -20,-57 -20,-50 L-24,-3 Q0,2 24,-3 L20,-50 C20,-57 18,-62 10,-64 Z" fill={THOBE} />
      <Path d="M0,-62 V-38" stroke={THOBE_SHADE} strokeWidth={1.4} />
      <Rect x={-5} y={-69} width={10} height={8} fill="#c78d68" />
      <Circle cx={0} cy={-80} r={15} fill={SKIN} />
      <Path d="M-15,-82 C-16,-101 16,-101 15,-82 C9,-88 -9,-88 -15,-82 Z" fill={HAIR} />
      <Path d="M-14.5,-87 C-13,-102 13,-102 14.5,-87 C8,-92 -8,-92 -14.5,-87 Z" fill="#fff" stroke={THOBE_SHADE} strokeWidth={1} />
      <Circle cx={-5} cy={-79} r={1.7} fill={HAIR} />
      <Circle cx={5} cy={-79} r={1.7} fill={HAIR} />
      <Path d="M-5,-73 Q0,-67 5,-73 Z" fill="#fff" stroke="#a45f45" strokeWidth={0.8} />
    </G>
  );
}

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
      <Line x1={0} y1={-300} x2={0} y2={0} stroke="#d9a24a" strokeWidth={1.4} />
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
      <Man x={180} y={256} pose="case" id="ny" scale={0.98} />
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
      <Lantern x={236} y={54} />
      <Lantern x={300} y={88} scale={0.8} />
      <Lantern x={176} y={30} scale={0.65} />
      <Path d="M0,230 Q180,212 360,230 V270 H0 Z" fill="#17173f" />
      <Man x={180} y={258} pose="coffee" id="rm" scale={0.94} white />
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
      <Man x={150} y={258} pose="wave" id="ef" scale={0.98} />
      <Boy x={236} y={260} scale={0.98}>
        <Balloon x={24} y={-146} color="#d0433a" toX={28} toY={-86} />
        <Balloon x={48} y={-132} color="#0151e3" toX={28} toY={-86} />
        <Balloon x={2} y={-128} color="#ffcf70" toX={28} toY={-86} />
      </Boy>
    </>
  );
}

function Sheep({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Ellipse cx={0} cy={1} rx={34} ry={5} fill="#000" opacity={0.16} />
      <Path d="M-16,-14 V0 M-6,-12 V0 M10,-12 V0 M19,-14 V0" stroke="#4a3527" strokeWidth={5} strokeLinecap="round" />
      {[[-20, -26, 12], [-10, -36, 13], [6, -38, 14], [19, -30, 12], [14, -20, 13], [-6, -20, 14], [-18, -18, 10], [0, -28, 16]].map(([cx, cy, r]) => (
        <Circle key={`${cx}${cy}`} cx={cx} cy={cy} r={r} fill="#fdf8ee" />
      ))}
      <Ellipse cx={-34} cy={-36} rx={9.5} ry={12} fill="#4a3527" transform="rotate(18 -34 -36)" />
      <Ellipse cx={-23} cy={-42} rx={7} ry={3.6} fill="#4a3527" transform="rotate(24 -23 -42)" />
      <Circle cx={-37} cy={-39} r={1.8} fill="#fff" />
      <Circle cx={-30} cy={-48} r={6.5} fill="#fdf8ee" />
    </G>
  );
}

function EidAdha() {
  return (
    <>
      <Circle cx={74} cy={80} r={26} fill="#fff1c9" />
      <Path d="M220,70 q12,-16 28,-6 q18,-10 28,8 h-60 Z M120,48 q8,-11 20,-4 q12,-7 20,6 h-42 Z" fill="#fff" opacity={0.75} />
      <Path d="M0,190 Q70,140 150,184 T360,168 V270 H0 Z" fill="#e3b06d" />
      <Path d="M212,232 L246,158 L282,178 L318,156 L352,232 Z" fill="#2f2723" />
      <Path d="M224,206 L342,206 M232,190 L336,190" stroke="#d0433a" strokeWidth={4} />
      <Path d="M264,232 L282,180 L300,232 Z" fill="#7d3b2c" />
      <Palm x={34} y={226} scale={0.9} />
      <Path d="M0,224 Q180,204 360,226 V270 H0 Z" fill="#cf9450" />
      <Man x={170} y={256} pose="wave" id="ea" scale={0.98} />
      <Sheep x={84} y={258} />
      <Sheep x={268} y={262} scale={0.8} />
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
      <Man x={180} y={258} pose="coffee" id="fd" scale={0.98} />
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
      <Man x={150} y={258} pose="wave" id="nd" scale={0.98} />
      <Path d="M195,130 V68" stroke="#f0e2c0" strokeWidth={2.6} strokeLinecap="round" />
      <Path d="M196,69 Q212,60 226,69 T256,69 V94 Q242,102 226,94 T196,94 Z" fill="#12a35c" stroke="#fff" strokeWidth={1.4} />
      <Boy x={240} y={260} scale={0.95}>
        <Balloon x={26} y={-140} color="#12a35c" toX={28} toY={-86} />
        <Balloon x={4} y={-126} color="#ffffff" toX={28} toY={-86} />
      </Boy>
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

/** Height of the drawing on this screen: its own shape, but never most of a tablet or a sideways phone. */
export function useOccasionArtHeight() {
  const { width } = useWindowDimensions();
  return Math.round(Math.min((width * H) / W, 340));
}

/** The picture at the top of an occasion's page. Drawn, so it needs no photo or licence. */
export default function OccasionArt({ id, topInset = 0 }: { id: OccasionId; topInset?: number }) {
  const { width } = useWindowDimensions();
  // In points, not percentages: on iPhone "100%" of a scrolling page let the
  // drawing grow until it filled the screen.
  const height = useOccasionArtHeight();
  const Scene = SCENES[id];
  const [top, bottom] = SKY[id];
  return (
    <View
      style={{ width, height: height + topInset, paddingTop: topInset, backgroundColor: top, overflow: 'hidden' }}
      accessible
      accessibilityRole="image"
      accessibilityLabel="رسمة المناسبة"
    >
      <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={top} />
            <Stop offset="1" stopColor={bottom} />
          </LinearGradient>
        </Defs>
        <Rect width={W} height={H} fill="url(#sky)" />
        <Scene />
      </Svg>
    </View>
  );
}
