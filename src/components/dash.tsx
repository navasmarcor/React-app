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

/** Runs of same-colored pixels, so the drawing needs a few dozen rectangles instead of hundreds. */
const RUNS = SPRITE.flatMap((row, y) => {
  const runs: { x: number; y: number; w: number; fill: string }[] = [];
  let x = 0;
  while (x < row.length) {
    const ch = row[x];
    let end = x;
    while (end + 1 < row.length && row[end + 1] === ch) end++;
    if (COLORS[ch]) runs.push({ x, y, w: end - x + 1, fill: COLORS[ch] });
    x = end + 1;
  }
  return runs;
});

/** `pixel` is the size of one pixel on screen. */
export function DashSprite({ pixel = 3, label }: { pixel?: number; label?: string }) {
  return (
    <Svg
      width={DASH_COLS * pixel}
      height={DASH_ROWS * pixel}
      viewBox={`0 0 ${DASH_COLS} ${DASH_ROWS}`}
      accessible={!!label}
      accessibilityLabel={label}>
      {RUNS.map((r, i) => (
        <Rect key={i} x={r.x} y={r.y} width={r.w} height={1.02} fill={r.fill} />
      ))}
    </Svg>
  );
}
