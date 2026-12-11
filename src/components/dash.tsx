import Svg, { Rect } from 'react-native-svg';

/**
 * Dash, the helper bunny, as 8-bit pixel art. Each letter is one pixel:
 * K outline, W fur, P inner ear and cheeks, B headband, R nose and race bib.
 */
const SPRITE = [
  '....KKK......KKK.......',
  '...KWWWK....KWWWK......',
  '...KWPWK....KWPWK......',
  '...KWPWK....KWPWK......',
  '...KWPWK....KWPWK......',
  '...KWPWK....KWPWK......',
  '...KWPWK....KWPWK......',
  '...KWWWKKKKKKWWWK......',
  '..KWWWWWWWWWWWWWWK...BB',
  '.KBBBBBBBBBBBBBBBBK.B..',
  '.KBBBBBBBBBBBBBBBBK.B..',
  'KWWWWWWWWWWWWWWWWWWK.BB',
  'KWWKKWWWWWWWWWWKKWWK...',
  'KWWKKWWWWWWWWWWKKWWK...',
  'KWPWWWWWWRRWWWWWWPWK...',
  'KWWWWWWWKWWKWWWWWWWK...',
  '.KWWWWWWWKKWWWWWWWK.K..',
  '..KKWWWWWWWWWWWWKK..K..',
  '....KKKKKKKKKKKK...K...',
  '...KWWWWWWWWWWWWK.K....',
  '..KWWWWRRRRRRWWWWK.....',
  '..KWWWWRRRRRRWWWWK.....',
  '..KWWWWRRRRRRWWWWK.....',
  '..KWWWWRRRRRRWWWWK.....',
  '...KWWWWWWWWWWWWK......',
  '..KWWWKKWWWWKKWWWK.....',
  '.KWWWWK......KWWWWK....',
  '.KKKKKK......KKKKKK....',
];

const COLORS: Record<string, string> = {
  K: '#152033',
  W: '#ffffff',
  P: '#f6b9b3',
  B: '#1f5fd6',
  R: '#e8261a',
};

export const DASH_COLS = SPRITE[0].length;
export const DASH_ROWS = SPRITE.length;

/** open: normal. shut: eyes closed (blinking or asleep). chew: mouth closed, for eating. */
export type DashFace = 'open' | 'shut' | 'chew';

/** Pixels that change for each face: [row, column, letter]. Eyes are at rows 12 and 13, the mouth at 15 and 16. */
const FACE_PIXELS: Record<DashFace, [number, number, string][]> = {
  open: [],
  shut: [
    [12, 3, 'W'], [12, 4, 'W'], [12, 15, 'W'], [12, 16, 'W'],
    [13, 2, 'K'], [13, 17, 'K'],
  ],
  chew: [
    [15, 9, 'K'], [15, 10, 'K'],
    [16, 9, 'W'], [16, 10, 'W'],
  ],
};

type Run = { x: number; y: number; w: number; fill: string };

/** Runs of same-colored pixels, so a drawing needs a few dozen rectangles instead of hundreds. */
export function pixelRuns(rows: string[], colors: Record<string, string>): Run[] {
  return rows.flatMap((row, y) => {
    const runs: Run[] = [];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      let end = x;
      while (end + 1 < row.length && row[end + 1] === ch) end++;
      if (colors[ch]) runs.push({ x, y, w: end - x + 1, fill: colors[ch] });
      x = end + 1;
    }
    return runs;
  });
}

function withFace(face: DashFace) {
  const rows = SPRITE.map((r) => r.split(''));
  for (const [y, x, ch] of FACE_PIXELS[face]) rows[y][x] = ch;
  return rows.map((r) => r.join(''));
}

const RUNS: Record<DashFace, Run[]> = {
  open: pixelRuns(SPRITE, COLORS),
  shut: pixelRuns(withFace('shut'), COLORS),
  chew: pixelRuns(withFace('chew'), COLORS),
};

/** Draws pixel art from rows of letters. `pixel` is the size of one pixel on screen. */
export function Pixels({ rows, colors, pixel, label }: { rows: string[]; colors: Record<string, string>; pixel: number; label?: string }) {
  const runs = pixelRuns(rows, colors);
  const cols = Math.max(...rows.map((r) => r.length));
  return (
    <Svg width={cols * pixel} height={rows.length * pixel} viewBox={`0 0 ${cols} ${rows.length}`} {...(label ? { accessible: true, accessibilityLabel: label } : {})}>
      {runs.map((r, i) => (
        <Rect key={i} x={r.x} y={r.y} width={r.w} height={1.02} fill={r.fill} />
      ))}
    </Svg>
  );
}

/** `pixel` is the size of one pixel on screen. */
export function DashSprite({ pixel = 3, label, face = 'open' }: { pixel?: number; label?: string; face?: DashFace }) {
  return (
    <Svg
      width={DASH_COLS * pixel}
      height={DASH_ROWS * pixel}
      viewBox={`0 0 ${DASH_COLS} ${DASH_ROWS}`}
      {...(label ? { accessible: true, accessibilityLabel: label } : {})}>
      {RUNS[face].map((r, i) => (
        <Rect key={i} x={r.x} y={r.y} width={r.w} height={1.02} fill={r.fill} />
      ))}
    </Svg>
  );
}

/** A carrot, eaten from the tip: bites 0 to 2. */
const CARROT = [
  '...G.G',
  '....GG',
  '..OOO.',
  '.OOOO.',
  '.OOO..',
  'OOO...',
  'OO....',
];
const CARROT_COLORS = { O: '#f28c28', G: '#3fa34d' };
export function Carrot({ pixel, bites = 0 }: { pixel: number; bites?: number }) {
  return <Pixels rows={CARROT.slice(0, CARROT.length - bites * 2)} colors={CARROT_COLORS} pixel={pixel} />;
}

const HEART = ['.RR.RR.', 'RRRRRRR', 'RRRRRRR', '.RRRRR.', '..RRR..', '...R...'];
export function Heart({ pixel }: { pixel: number }) {
  return <Pixels rows={HEART} colors={{ R: '#e8261a' }} pixel={pixel} />;
}
