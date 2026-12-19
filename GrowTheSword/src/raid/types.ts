/** 레이드 화면이 쓰는 타입. 서버(백엔드)가 생기면 이 모양에 맞춰 응답을 내려주면 된다. */

/** 장착할 수 있는 검 한 자루 (강화 창·보관함에서 읽어 온 복사본) */
export interface RaidSword {
  id: string;
  /** 레이드 특수검 번호 1~5 */
  sp?: number | null;
  /** 등급 스텝 0~116 (engine의 lvl) */
  lvl: number;
  /** 'forge' = 강화 중인 검, 'storage' = 보관함 */
  from: 'forge' | 'storage';
}

export interface Boss {
  /** 보스 번호 (BOSSES의 id, 1~5) */
  id: number;
  name: string;
  /** 그림 경로 */
  img: string;
  /** 이 보스의 분위기 색 (배경 빛) */
  glow: string;
  maxHp: number;
  hp: number;
  /** 이벤트 종료 시각 (ms epoch) */
  endAt: number;
}

export interface RankEntry {
  nick: string;
  damage: number;
  me?: boolean;
  /** 상위 목록 밖의 내 순위 */
  rank?: number;
}

export interface RaidSnapshot {
  boss: Boss;
  /** 지금 열려 있고 보스가 살아 있다 */
  open: boolean;
  defeated: boolean;
  /** 막타를 친 사람 */
  lastHit: string | null;
  /** 다음 레이드까지 남은 ms (모르면 0) */
  nextIn: number;
  myDamage: number;
  ranking: RankEntry[];
}

/** 화면에 먼저 띄우는 타격 (실제 피해는 서버가 계산한다) */
export interface HitResult {
  damage: number;
  crit: boolean;
}
