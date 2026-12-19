import { artFor, swordImg, swordName } from './swords';
import type { RaidSword } from './types';

interface Props {
  swords: RaidSword[];
  equippedId: string | null;
  onPick: (s: RaidSword) => void;
  onClose: () => void;
}

/** 장착할 검 고르기. 인벤은 그대로 두고 복사만 한다 */
export default function SwordPicker({ swords, equippedId, onPick, onClose }: Props) {
  return (
    <div className="rd-back" onClick={onClose} role="dialog" aria-modal="true" aria-label="검 장착">
      <div className="px rd-pop" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <h3 className="h3">장착할 검 선택</h3>
          <button className="btn sm" onClick={onClose}>닫기</button>
        </div>
        <p className="desc">고른 검은 이 화면에만 장착돼요. 강화·보관함의 검은 그대로 남아요.</p>
        {swords.length === 0 ? (
          <p className="desc">장착할 수 있는 검이 없어요. 강화 탭에서 검을 먼저 만들어 보세요.</p>
        ) : (
          <div className="rd-plist">
            {swords.map((s) => (
              <button key={s.id} className={'rd-pitem' + (s.id === equippedId ? ' on' : '')} onClick={() => onPick(s)}>
                <img src={swordImg(artFor(s.lvl, s.sp))} alt="" />
                <span className="rd-pname">{swordName(s.lvl, s.sp)}</span>
                <span className="desc">+{s.lvl} · {s.from === 'forge' ? '강화 중' : '보관함'}</span>
                {s.id === equippedId && <span className="rd-tag">장착 중</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
