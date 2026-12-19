import { api } from '../adminApi';
import { fmt, Loading, Stat, useLoad } from '../ui';

const FURNACE: Record<string, string> = { ember: '잔불', steady: '안정', blaze: '맹렬', overheat: '과열', blue: '청염', black: '흑염' };

export default function Dashboard() {
  const s = useLoad(() => api.dashboard(), []);
  const d = s.data?.data;
  return (
    <>
      <h1>대시보드</h1>
      <Loading s={s} />
      {d && (
        <>
          <div className="ad-grid">
            <Stat label="가입자" value={fmt(d.players)} sub={`밴 ${d.banned}명`} />
            <Stat label="골드 총량" value={fmt(d.gold_total)} sub={`1인 평균 ${fmt(d.gold_avg)}`} />
            <Stat label="방지권 / 초급·고급 부적" value={`${fmt(d.ticket_total)} / ${fmt(d.charm_lo_total)} / ${fmt(d.charm_hi_total)}`} />
            <Stat label="거래소" value={`매물 ${fmt(d.listings)}`} sub={`최근 24시간 거래 ${fmt(d.trades_24h)}건`} />
            <Stat label="공용 화로" value={FURNACE[d.furnace.state] ?? d.furnace.state} sub={`열기 ${d.furnace.heat} · 연료 ${d.furnace.fuel}`} />
          </div>
          <h2>단계별 검 수</h2>
          <div className="ad-bars">
            {d.steps.map((x) => {
              const max = Math.max(...d.steps.map((y) => y.count));
              return (
                <div key={x.step} className="ad-bar" title={`+${x.step}: ${x.count}자루`}>
                  <div style={{ height: `${(x.count / max) * 100}%` }} />
                  <span>{x.step}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
