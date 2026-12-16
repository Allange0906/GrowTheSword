import { memo } from 'react';
import { PAGES, type PageId } from '../routes';

/** 강화 페이지에서만 보이는 판매 버튼 + 강화 상태 (CSS가 body[data-page]로 숨김) */
const ActionBar = memo(function ActionBar() {
  return (
    <div className="actionbar" id="actionbar">
      <button className="btn" id="sellBtn">판매</button>
      <div className="enhstat act" id="enhanceBtn" role="button" tabIndex={0} aria-live="polite">집중 강화</div>
    </div>
  );
});

/** 하단 고정: 강화 버튼 + 탭(라우트 이동) */
export default function Dock({ page, onSelect }: { page: PageId; onSelect: (id: PageId) => void }) {
  return (
    <div className="dock">
      <ActionBar />
      <nav className="bottomnav" role="tablist" aria-label="페이지">
        {PAGES.map((p) => (
          <button
            key={p.id}
            className="tab"
            role="tab"
            id={`tab-${p.id}`}
            aria-selected={p.id === page}
            data-page={p.id}
            onClick={() => onSelect(p.id)}
          >
            {/* 아이콘 그림은 엔진이 픽셀 아이콘으로 채운다 */}
            <i className={`ni ni-${p.id}`}></i>
            {p.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
