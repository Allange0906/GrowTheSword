/** 임시 보스 그림 (16×16 픽셀 골렘). 진짜 이미지가 정해지면 이 컴포넌트만 <img>로 바꾸면 된다. */
const ROWS = [
  '................',
  '....BBBBBBBB....',
  '...BGGGGGGGGB...',
  '..BGGGGGGGGGGB..',
  '..BGGEEGGEEGGB..',
  '..BGGEEGGEEGGB..',
  '..BGGGGGGGGGGB..',
  '...BGGRRRRGGB...',
  '..BBGGGGGGGGBB..',
  '.BGGBGGGGGGBGGB.',
  '.BGGBGGRRGGBGGB.',
  '.BGGBGGGGGGBGGB.',
  '..BB.BGGGGB.BB..',
  '.....BGGBGGB....',
  '....BBGB..BGBB..',
  '....BBB....BBB..',
];
const COL: Record<string, string> = { B: '#2e1d4a', G: '#6a5a8c', E: '#ffe17d', R: '#f8683c' };

export default function BossArt() {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="rd-art" aria-hidden="true">
      {ROWS.flatMap((row, y) =>
        [...row].map((c, x) => (COL[c] ? <rect key={x + ',' + y} x={x} y={y} width="1" height="1" fill={COL[c]} /> : null)),
      )}
    </svg>
  );
}
