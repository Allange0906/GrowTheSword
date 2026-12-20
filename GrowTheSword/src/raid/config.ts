/**
 * 레이드 화면 쪽 수치. 보스 체력·여는 시각·피해 계산은 **서버**가 정한다
 * (supabase/migrations/20261219000000_raid.sql).
 */
export const RAID = {
  /** 터치 사이 최소 간격 (ms). 서버의 연타 제한과 같은 값 */
  hitIntervalMs: 450,
  /** 화면에 먼저 띄우는 피해 숫자. 서버 식과 같게 둔다 */
  damage: { base: 100, perStep: 30, critRate: 0.1, critMul: 2, spread: 0.15 },
  /** 모은 타격을 보내는 간격 (ms). 사람마다 조금씩 흩뜨린다 */
  flushMs: 3000,
  /** 랭킹·시간을 다시 읽는 간격 (ms) */
  refreshMs: 10000,
  /** 화면에 표시하는 기여 랭킹 줄 수 */
  rankRows: 10,
  /** 남은 시간 표시 갱신 (ms) */
  uiTickMs: 1000,
};
