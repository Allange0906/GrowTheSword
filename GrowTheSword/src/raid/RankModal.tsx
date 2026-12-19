import { RAID } from './config';
import type { RankEntry } from './types';

interface Props { ranking: RankEntry[]; onClose: () => void }

/** 기여 랭킹 (이번 레이드 누적 피해 순) */
export default function RankModal({ ranking, onClose }: Props) {
  const top = ranking.slice(0, RAID.rankRows);
  const myIdx = ranking.findIndex((r) => r.me);
  return (
    <div className="rd-back" onClick={onClose} role="dialog" aria-modal="true" aria-label="기여 랭킹">
      <div className="px rd-pop" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <h3 className="h3">기여 랭킹</h3>
          <button className="btn sm" onClick={onClose}>닫기</button>
        </div>
        <div className="list rk">
          {top.map((r, i) => (
            <div key={r.nick + i} className={'rd-rk' + (r.me ? ' me' : '')}>
              <span className="rd-no">{r.rank ?? i + 1}</span>
              <span className="rd-nick">{r.nick}{r.me ? ' (나)' : ''}</span>
              <span className="rd-dmg">{r.damage.toLocaleString()}</span>
            </div>
          ))}
          {myIdx >= RAID.rankRows && (
            <div className="rd-rk me">
              <span className="rd-no">{ranking[myIdx].rank ?? myIdx + 1}</span>
              <span className="rd-nick">{ranking[myIdx].nick} (나)</span>
              <span className="rd-dmg">{ranking[myIdx].damage.toLocaleString()}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
