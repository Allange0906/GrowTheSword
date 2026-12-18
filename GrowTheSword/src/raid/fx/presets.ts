import type { FxEngine } from './engine';

/**
 * 검 20종의 타격 이펙트. 맨 아래 PRESETS[검번호-1](e, o) 한 줄씩 정의한다.
 *  - 일반 타격: 그 검의 개성이 드러나는 작은 연출
 *  - 치명타(o.crit): 강화 > 검 살펴보기의 마무리 연출 (불기둥·무지개 호·용·연꽃 …)
 *  - 검이 높을수록(단계 t 0~4) 크기·입자 수가 커진다 (o.s)
 * 수치(색, 개수, 크기)는 여기서 바로 고치면 된다.
 */
export interface Opt { x: number; y: number; s: number; t: number; crit: boolean }

const PI = Math.PI;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const UP: [number, number] = [-PI * 0.9, -PI * 0.1];
const ALL: [number, number] = [0, PI * 2];

/** 대각선 베기: 오른쪽 위 → 왼쪽 아래(기본). ang 라디안 */
function slash(e: FxEngine, o: Opt, cols: string[], w: number, ang = -0.65, delay = 0, bow = 0.2) {
  const L = 34 * o.s ** 0.5 + 6, dx = Math.cos(ang) * L, dy = Math.sin(ang) * L;
  e.streak(o.x + dx, o.y + dy, o.x - dx, o.y - dy, { cols, w: w * o.s ** 0.4, bow, delay });
}

const COL = {
  leaf: ['#a8c64a', '#6c7834', '#d6e07a'], wood: ['#c9985f', '#9a6f55', '#ece8e3'], petal: ['#ffd0e0', '#ff9fc0', '#ffffff'],
  iron: ['#cbc6c2', '#ffffff', '#ffe17d'], steel: ['#9aa4b8', '#ffffff', '#ffe17d'],
  teal: ['#2bd0bf', '#0fb3ba', '#d8fff8'], fire: ['#ffe17d', '#f8683c', '#f9a03c'], blue: ['#8fd0ff', '#5b8cff', '#ffffff'],
  red: ['#ff6655', '#ffb0a8', '#ffffff'], rainbow: ['#ff6655', '#f9a03c', '#ffe17d', '#a8c64a', '#2bd0bf', '#5b8cff', '#b9a6e8'],
  forest: ['#a8c64a', '#6c7834', '#d6e07a'], frost: ['#ffe17d', '#d8fff8', '#ffffff'], wind: ['#d8fff8', '#a8e6e0', '#ffffff'],
  dragon: ['#5ff0e0', '#8fd0ff', '#ffffff'], lotus: ['#ff7fb0', '#ff4f8f', '#ffd0e0'], sun: ['#ffe17d', '#fff6cf', '#f9a03c'],
  lava: ['#ff4f1f', '#f9a03c', '#ffe17d', '#7a1f2b'], nebula: ['#b9a6e8', '#8fd0ff', '#ffffff', '#ff9ff0'],
  abyss: ['#7a52b8', '#c7b0ff', '#ffffff', '#2e1d4a'], void: ['#ffffff', '#fff6cf', '#d8fff8'],
};

type Fn = (e: FxEngine, o: Opt) => void;

/* ---------------- 1~5: 평범한 검 (단계 0) ---------------- */
const p1: Fn = (e, o) => { // 나뭇가지: 가는 베기 + 마른 잎
  slash(e, o, ['#cbc6c2', '#fff'], 2.5, -0.7);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 22 : 5, cols: COL.leaf, shape: 'leaf', rot: true, spin: 6, speed: [15, 55], angle: UP, life: [0.7, 1.2], size: [1.6, 2.6], g: 30, sway: 14 });
};
const p2: Fn = (e, o) => { // 목검: 둔탁하게 쾅, 나뭇조각
  slash(e, o, ['#c9985f', '#ece8e3'], 5, -0.35, 0, 0.05);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 18 : 7, cols: COL.wood, speed: [40, 100], angle: UP, life: [0.4, 0.7], size: [2, 3.4], g: 220 });
  e.ring(o.x, o.y + 8, { r0: 3, r1: o.crit ? 30 : 16, w: 3, col: '#ece8e3', sy: 0.4, life: 0.3 });
};
const p3: Fn = (e, o) => { // 꽃무늬 과도: 꽃잎이 흩날림
  slash(e, o, ['#ffd0e0', '#fff'], 3, -0.9);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 30 : 8, cols: COL.petal, shape: 'petal', rot: true, spin: 5, speed: [14, o.crit ? 90 : 50], angle: ALL, life: [0.8, 1.4], size: [1.8, 3], g: 16, sway: 16 });
  if (o.crit) e.ring(o.x, o.y, { r0: 4, r1: 34, col: '#ffd0e0', w: 2, life: 0.5 });
};
const p4: Fn = (e, o) => { // 철검: 철 불꽃이 튄다
  slash(e, o, ['#cbc6c2', '#fff'], 4, -0.5);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 34 : 10, cols: COL.iron, shape: 'line', speed: [60, 150], angle: ALL, life: [0.18, 0.4], size: [1.6, 2.6], g: 120, drag: 1.2 });
  if (o.crit) e.burst({ x: o.x, y: o.y, n: 1, cols: ['#fff'], shape: 'star4', speed: [0, 0], size: [9, 9], life: [0.25, 0.25] });
};
const p5: Fn = (e, o) => { // 강철 대검: 묵직한 내려찍기 + 충격파
  slash(e, o, ['#9aa4b8', '#fff'], 7, -1.35, 0, 0.02);
  e.ring(o.x, o.y + 10, { r0: 4, r1: o.crit ? 60 : 34, w: 4, col: '#ece8e3', sy: 0.38, life: 0.4 });
  if (o.crit) e.ring(o.x, o.y + 10, { r0: 4, r1: 44, w: 3, col: '#9aa4b8', sy: 0.38, life: 0.5, delay: 0.08 });
  e.burst({ x: o.x, y: o.y + 12, n: o.crit ? 18 : 8, cols: ['#cbc6c2', '#9a96ad'], speed: [20, 70], angle: UP, life: [0.4, 0.7], size: [2, 4], g: 90 });
  e.shake(o.crit ? 5 : 2);
};

/* ---------------- 6~10: 색이 있는 검 (단계 1) ---------------- */
const p6: Fn = (e, o) => { // 청옥검: 물 흐르듯 8자 + 물방울, 치명타는 물결이 번진다
  const pts: [number, number][] = [];
  for (let i = 0; i <= 28; i++) { const a = (i / 28) * PI * 2; pts.push([o.x + Math.sin(a) * 26 * o.s ** 0.3, o.y + Math.sin(a * 2) * 12]); }
  e.poly(pts, { cols: COL.teal, w: 5 * o.s ** 0.3, life: 0.45 });
  e.burst({ x: o.x, y: o.y, n: o.crit ? 26 : 8, cols: COL.teal, shape: 'drop', speed: [30, 90], angle: UP, life: [0.5, 0.9], size: [2, 3.6], g: 200 });
  if (o.crit) for (let i = 0; i < 3; i++) e.ring(o.x, o.y + 6, { r0: 4, r1: 56, w: 3, col: COL.teal[i % 2], sy: 0.5, life: 0.6, delay: i * 0.12 });
};
const p7: Fn = (e, o) => { // 화염검: 불꽃 연타, 치명타는 불기둥
  slash(e, o, ['#f8683c', '#ffe17d'], 6, -0.7);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 30 : 12, cols: COL.fire, speed: [20, 80], angle: UP, life: [0.5, 1], size: [2, 4], endSize: 0.5, g: -60, drag: 0.6 });
  if (o.crit) { e.pillar(o.x, o.y + 22, { w: 28 * o.s ** 0.3, h: 120, cols: ['#f8683c', '#f9a03c'], life: 0.8 }); e.burst({ x: o.x, y: o.y + 10, n: 40, cols: COL.fire, speed: [20, 70], angle: UP, life: [0.8, 1.4], size: [2, 4], endSize: 0.5, g: -90, spread: 14, delay: 0.05 }); }
};
const p8: Fn = (e, o) => { // 파란 장검: 한 번 긋고 멈춘 뒤, 늦게 베인 선이 터진다 (발도)
  const L = 46, a = o.crit ? -0.3 : -0.2;
  const draw = (ang: number, d: number) => {
    e.streak(o.x - Math.cos(ang) * L, o.y - Math.sin(ang) * L, o.x + Math.cos(ang) * L, o.y + Math.sin(ang) * L, { cols: ['#8fd0ff', '#5b8cff'], w: 3, life: 0.2, bow: 0, delay: d });
    e.later(d + 0.28, () => {
      e.flash('#cfe4ff', 0.25, 0.14);
      e.eff(0.4, (c, t) => { c.globalAlpha = 1 - t; c.strokeStyle = '#fff'; c.lineWidth = 3 + t * 4; c.beginPath(); c.moveTo(o.x - Math.cos(ang) * L, o.y - Math.sin(ang) * L); c.lineTo(o.x + Math.cos(ang) * L, o.y + Math.sin(ang) * L); c.stroke(); c.globalAlpha = 1; });
      e.burst({ x: o.x, y: o.y, n: 16, cols: COL.blue, shape: 'line', speed: [50, 140], angle: ang > -0.25 ? [ang + PI / 2 - 0.4, ang + PI / 2 + 0.4] : ALL, life: [0.2, 0.45], size: [1.5, 2.5], spread: L * 0.8 });
    });
  };
  draw(a, 0);
  if (o.crit) draw(0.5, 0.1);
};
const p9: Fn = (e, o) => { // 붉은 광선검: 붉은 광선 + 흰 심, 치명타는 X자 검기
  slash(e, o, ['#ff4040', '#ffb0a8'], 5, -0.7, 0, 0.05);
  if (o.crit) { slash(e, o, ['#ff4040', '#ffb0a8'], 6, -2.45, 0.06, 0.05); e.flash('#ff6655', 0.3, 0.25, 0.06); e.ring(o.x, o.y, { r0: 3, r1: 46, w: 3, col: '#ff6655', life: 0.4, delay: 0.06 }); }
  e.burst({ x: o.x, y: o.y, n: o.crit ? 26 : 8, cols: COL.red, shape: 'line', speed: [50, 130], angle: ALL, life: [0.2, 0.45], size: [1.5, 2.6], drag: 1 });
};
const p10: Fn = (e, o) => { // 무지개검: 일곱 빛 궤적, 치명타는 무지개 호
  if (!o.crit) {
    COL.rainbow.forEach((col, i) => {
      const off = (i - 3) * 2.6;
      e.streak(o.x + 34, o.y - 26 + off, o.x - 34, o.y + 26 + off, { cols: [col], w: 2.6, life: 0.34, bow: 0.15, delay: i * 0.012, core: false });
    });
    e.burst({ x: o.x, y: o.y, n: 10, cols: COL.rainbow, shape: 'star4', speed: [20, 70], angle: ALL, life: [0.4, 0.8], size: [1.5, 2.6], twinkle: true });
  } else {
    e.eff(0.9, (c, t) => {
      const sw = Math.min(1, t / 0.35), a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      COL.rainbow.forEach((col, i) => {
        c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = 4;
        c.beginPath(); c.arc(o.x, o.y + 34, 50 - i * 4.4, PI, PI + PI * sw); c.stroke();
      });
      c.globalAlpha = 1;
    });
    e.burst({ x: o.x, y: o.y - 10, n: 36, cols: COL.rainbow, shape: 'star4', speed: [20, 90], angle: UP, life: [0.6, 1.2], size: [1.5, 3], twinkle: true, g: 20, spread: 40, delay: 0.1 });
  }
};

/* ---------------- 11~15: 이름 있는 검 (단계 2) ---------------- */
const p11: Fn = (e, o) => { // 숲의 거목검: 묵직하게 내리치고 잎이 쏟아진다, 치명타는 땅이 갈라진다
  slash(e, o, ['#6c7834', '#d6e07a'], 8, -1.3, 0, 0.02);
  e.burst({ x: o.x, y: o.y - 10, n: o.crit ? 40 : 16, cols: COL.forest, shape: 'leaf', rot: true, spin: 6, speed: [20, 90], angle: ALL, life: [0.8, 1.5], size: [2, 3.4], g: 40, sway: 18 });
  e.ring(o.x, o.y + 12, { r0: 4, r1: o.crit ? 64 : 38, w: 4, col: '#a8c64a', sy: 0.36, life: 0.45 });
  if (o.crit) {
    e.eff(0.9, (c, t) => { // 땅이 갈라지는 선
      c.globalAlpha = 1 - t * t; c.strokeStyle = '#3d4620'; c.lineWidth = 2;
      for (let i = 0; i < 6; i++) { const a = PI * (0.1 + 0.16 * i), r = Math.min(1, t / 0.25) * (36 + (i % 2) * 14); c.beginPath(); c.moveTo(o.x, o.y + 16); c.lineTo(o.x + Math.cos(a) * r * 1.4 - (i > 2 ? 0 : 0), o.y + 16 + Math.sin(a) * r * 0.35); c.stroke(); }
      c.globalAlpha = 1;
    });
    e.shake(7);
  } else e.shake(3);
};
const p12: Fn = (e, o) => { // 서리 황금검: 높이를 바꿔 세 번 찌르고 얼음이 걸린다, 치명타는 서리 폭발
  const ys = [-12, 4, -4];
  ys.forEach((dy, i) => {
    const d = i * 0.07, x = o.x + (i - 1) * 8;
    e.streak(x - 40, o.y + dy, x + 2, o.y + dy, { cols: ['#ffe17d', '#d8fff8'], w: 2.6, life: 0.16, bow: 0, delay: d });
    e.burst({ x, y: o.y + dy, n: 4, cols: COL.frost, shape: 'shard', rot: true, speed: [20, 60], angle: ALL, life: [0.5, 0.9], size: [1.6, 2.6], delay: d + 0.04, g: 20 });
    e.burst({ x, y: o.y + dy, n: 1, cols: ['#fff'], shape: 'star4', speed: [0, 0], size: [5, 5], life: [0.25, 0.25], delay: d + 0.04 });
  });
  if (o.crit) {
    e.later(0.22, () => {
      e.flash('#d8fff8', 0.4, 0.3);
      e.ring(o.x, o.y, { r0: 3, r1: 60, w: 4, col: '#d8fff8', life: 0.5 });
      e.burst({ x: o.x, y: o.y, n: 28, cols: COL.frost, shape: 'shard', rot: true, speed: [40, 130], angle: ALL, life: [0.7, 1.3], size: [2, 3.6], drag: 1.2 });
      e.burst({ x: o.x, y: o.y, n: 20, cols: ['#fff', '#d8fff8'], shape: 'star4', speed: [10, 70], angle: ALL, life: [0.8, 1.4], size: [1.5, 2.6], twinkle: true, spread: 30 });
    });
  }
};
const p13: Fn = (e, o) => { // 회오리검: 나선이 휘감는다, 치명타는 회오리 기둥
  const n = o.crit ? 64 : 22;
  for (let i = 0; i < n; i++) {
    const a0 = rnd(0, PI * 2), r0 = rnd(6, o.crit ? 34 : 24), h = rnd(0, 1);
    e.eff(rnd(0.4, 0.8), (c, t) => {
      const a = a0 + t * 9, r = r0 * (0.5 + t * 0.6);
      const x = o.x + Math.cos(a) * r, y = o.y + 22 - (o.crit ? h * 80 : h * 34) * t - 4 + Math.sin(a) * r * 0.3;
      c.globalAlpha = 1 - t; c.fillStyle = COL.wind[i % 3]; c.fillRect(Math.round(x), Math.round(y), 2, 2); c.globalAlpha = 1;
    }, rnd(0, 0.15));
  }
  e.ring(o.x, o.y + 14, { r0: 4, r1: o.crit ? 48 : 28, w: 3, col: '#d8fff8', sy: 0.35, life: 0.45 });
  if (o.crit) e.ring(o.x, o.y - 8, { r0: 4, r1: 36, w: 3, col: '#a8e6e0', sy: 0.35, life: 0.55, delay: 0.1 });
};
const p14: Fn = (e, o) => { // 청룡검: S자 번개, 치명타는 용이 헤엄쳐 지나간다
  const bolt = (dy: number, d: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 12; i++) pts.push([o.x - 44 + i * 7.4, o.y + dy + Math.sin(i * 0.9) * 10 + rnd(-3, 3)]);
    e.poly(pts, { cols: ['#3aa0ff', '#5ff0e0'], w: 4, life: 0.32, delay: d });
  };
  bolt(0, 0);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 24 : 7, cols: COL.dragon, shape: 'line', speed: [40, 120], angle: ALL, life: [0.2, 0.5], size: [1.5, 2.6] });
  if (o.crit) {
    bolt(-14, 0.05); bolt(14, 0.1);
    e.eff(0.9, (c, t) => { // 용: 점 여럿이 S자를 따라 간다 (머리가 앞)
      const N = 26;
      for (let i = N - 1; i >= 0; i--) {
        const u = Math.min(1, Math.max(0, t * 1.5 - i * 0.022)); if (u <= 0 || u >= 1) continue;
        const x = -10 + u * 180, y = o.y - 6 + Math.sin(u * 7) * 26;
        const s = 6 - (i / N) * 4; c.globalAlpha = 1 - Math.abs(u - 0.5) * 0.6;
        c.fillStyle = i === 0 ? '#fff' : i % 2 ? '#3aa0ff' : '#5ff0e0'; c.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), Math.ceil(s), Math.ceil(s));
        if (i === 0) { c.fillStyle = '#ffe17d'; c.fillRect(Math.round(x + 1), Math.round(y - 3), 2, 2); }
      }
      c.globalAlpha = 1;
    });
    e.flash('#8fd0ff', 0.25, 0.2);
  }
};
const p15: Fn = (e, o) => { // 홍련 초승검: 초승달 검기, 치명타는 연꽃이 핀다
  if (!o.crit) {
    for (let i = 0; i < 2; i++) e.eff(0.4, (c, t) => {
      const k = Math.min(1, t / 0.4), x = o.x - 40 + k * 80 * (i ? -1 : 1) * -1, y = o.y + (i ? 10 : -10);
      c.globalAlpha = 1 - t; c.strokeStyle = i ? '#ff4f8f' : '#ff7fb0'; c.lineWidth = 5 - t * 3;
      c.beginPath(); c.arc(x, y, 18, i ? -0.2 : PI - 1, i ? 1.7 : PI + 1.3 - 0.4); c.stroke(); c.globalAlpha = 1;
    }, i * 0.07);
    e.burst({ x: o.x, y: o.y, n: 10, cols: COL.lotus, shape: 'petal', rot: true, spin: 5, speed: [15, 55], angle: ALL, life: [0.8, 1.3], size: [1.8, 3], g: 14, sway: 14 });
  } else {
    e.eff(1.1, (c, t) => { // 겹겹의 꽃잎이 벌어진다
      const open = Math.min(1, t / 0.4), a = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * PI * 2 + layer * 0.3 + t * 0.6, r = (14 + layer * 12) * open;
        c.save(); c.translate(o.x + Math.cos(ang) * r * 1.1, o.y + 4 + Math.sin(ang) * r * 0.62); c.rotate(ang);
        c.globalAlpha = a; c.fillStyle = COL.lotus[layer]; c.beginPath(); c.ellipse(0, 0, 9 - layer * 1.5, 4.6 - layer * 0.7, 0, 0, 6.2832); c.fill(); c.restore();
      }
      c.globalAlpha = a; c.fillStyle = '#ffe17d'; c.fillRect(o.x - 2, o.y + 2, 4, 4); c.globalAlpha = 1;
    });
    e.burst({ x: o.x, y: o.y, n: 36, cols: COL.lotus, shape: 'petal', rot: true, spin: 5, speed: [20, 90], angle: ALL, life: [1, 1.8], size: [2, 3.4], g: 14, sway: 16, delay: 0.15 });
    e.flash('#ff7fb0', 0.22, 0.3);
  }
};

/* ---------------- 16~19: 시네마틱 검 (단계 3) ---------------- */
const p16: Fn = (e, o) => { // 태양의 창: 햇살이 사방으로 번쩍, 치명타는 태양이 터진다
  const rays = (n: number, len: number, w: number) => e.eff(0.5, (c, t) => {
    c.globalAlpha = 1 - t; c.strokeStyle = '#ffe17d'; c.lineWidth = w * (1 - t * 0.6);
    for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2 + t * 0.5, r0 = 8 + t * 6, r1 = r0 + len * Math.min(1, t * 4); c.beginPath(); c.moveTo(o.x + Math.cos(a) * r0, o.y + Math.sin(a) * r0); c.lineTo(o.x + Math.cos(a) * r1, o.y + Math.sin(a) * r1); c.stroke(); }
    c.globalAlpha = 1;
  });
  slash(e, o, ['#f9a03c', '#fff6cf'], 5, -1.2, 0, 0.02);
  rays(o.crit ? 16 : 10, o.crit ? 60 : 32, o.crit ? 4 : 2.5);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 30 : 10, cols: COL.sun, shape: 'star4', speed: [20, 90], angle: ALL, life: [0.5, 1], size: [1.5, 3], twinkle: true });
  if (o.crit) {
    e.eff(0.8, (c, t) => { const r = 6 + t * 40; c.globalAlpha = 1 - t * t; const g = c.createRadialGradient(o.x, o.y, 0, o.x, o.y, r); g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#ffe17d'); g.addColorStop(1, 'rgba(249,160,60,0)'); c.fillStyle = g; c.beginPath(); c.arc(o.x, o.y, r, 0, 6.2832); c.fill(); c.globalAlpha = 1; });
    e.ring(o.x, o.y, { r0: 6, r1: 70, w: 4, col: '#fff6cf', life: 0.55 });
    e.flash('#fff6cf', 0.5, 0.35);
  }
};
const p17: Fn = (e, o) => { // 용암 대검: 용암이 튄다, 치명타는 용암이 분출한다
  slash(e, o, ['#ff4f1f', '#ffe17d'], 8, -0.5, 0, 0.1);
  e.burst({ x: o.x, y: o.y + 6, n: o.crit ? 46 : 16, cols: COL.lava, shape: 'drop', speed: [40, o.crit ? 170 : 110], angle: [-PI * 0.85, -PI * 0.15], life: [0.6, 1.1], size: [2, 4.4], g: 240, spread: 8 });
  e.ring(o.x, o.y + 14, { r0: 4, r1: o.crit ? 56 : 30, w: 4, col: '#f9a03c', sy: 0.36, life: 0.4 });
  if (o.crit) {
    e.pillar(o.x, o.y + 20, { w: 20, h: 100, cols: ['#ff4f1f', '#f9a03c'], life: 0.7 });
    e.eff(1, (c, t) => { const g = c.createLinearGradient(0, 160, 0, 112); g.addColorStop(0, 'rgba(255,79,31,0.8)'); g.addColorStop(1, 'rgba(255,79,31,0)'); c.globalAlpha = 1 - t; c.fillStyle = g; c.fillRect(0, 112, 160, 48); c.globalAlpha = 1; }, 0, 1);
    e.shake(8); e.flash('#ff7a3c', 0.3, 0.3);
  } else e.shake(3);
};
const p18: Fn = (e, o) => { // 성운 수정검: 별이 흩뿌려진다, 치명타는 별자리가 이어진다
  slash(e, o, ['#b9a6e8', '#ff9ff0'], 4, -0.8);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 22 : 14, cols: COL.nebula, shape: 'star4', speed: [20, 100], angle: ALL, life: [0.6, 1.2], size: [1.6, 3.2], twinkle: true, drag: 0.8 });
  if (o.crit) {
    const pts: [number, number][] = [[o.x - 44, o.y + 18], [o.x - 22, o.y - 22], [o.x + 4, o.y + 6], [o.x + 26, o.y - 30], [o.x + 46, o.y + 4], [o.x + 20, o.y + 28]];
    e.dim(0.35, 1.1);
    e.eff(1.2, (c, t) => {
      const k = Math.min(1, t / 0.55) * (pts.length - 1), a = t < 0.8 ? 1 : 1 - (t - 0.8) / 0.2;
      c.globalAlpha = a; c.strokeStyle = '#b9a6e8'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) { if (k >= i) c.lineTo(pts[i][0], pts[i][1]); else { const f = k - (i - 1); if (f > 0) c.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f); break; } }
      c.stroke();
      pts.forEach((p, i) => { if (k >= i) { const s = 3 + Math.sin(t * 20 + i) * 1.2; c.fillStyle = i % 2 ? '#fff' : '#ff9ff0'; c.fillRect(p[0] - s, p[1] - 0.5, s * 2, 1); c.fillRect(p[0] - 0.5, p[1] - s, 1, s * 2); } });
      c.globalAlpha = 1;
    });
  }
};
const p19: Fn = (e, o) => { // 심연의 검: 사라졌다가 나타나 베고 검은 안개, 치명타는 심연이 열린다
  slash(e, o, ['#2e1d4a', '#c7b0ff'], 5, -0.75, 0.02);
  slash(e, o, ['#7a52b8', '#fff'], 3, -0.75, 0.1);
  e.burst({ x: o.x, y: o.y, n: o.crit ? 24 : 12, cols: COL.abyss, speed: [10, 50], angle: ALL, life: [0.7, 1.3], size: [3, 6], endSize: 1, g: -20, drag: 0.5, delay: 0.04 });
  if (o.crit) {
    e.dim(0.6, 1.2);
    e.eff(1.1, (c, t) => { // 안으로 빨려 들어가는 구멍
      const r = t < 0.5 ? 6 + t * 70 : 41 - (t - 0.5) * 80, a = t < 0.85 ? 1 : 1 - (t - 0.85) / 0.15;
      c.globalAlpha = a; c.fillStyle = '#05030f'; c.beginPath(); c.arc(o.x, o.y, Math.max(1, r), 0, 6.2832); c.fill();
      c.strokeStyle = '#c7b0ff'; c.lineWidth = 3; c.stroke(); c.globalAlpha = 1;
    }, 0, 2);
    for (let i = 0; i < 26; i++) { // 빨려 드는 입자
      const a = rnd(0, 6.28), r = rnd(40, 78), d = rnd(0, 0.35);
      e.eff(0.6, (c, t) => { const rr = r * (1 - t); c.globalAlpha = 1 - t * 0.5; c.fillStyle = i % 2 ? '#c7b0ff' : '#7a52b8'; c.fillRect(Math.round(o.x + Math.cos(a + t * 3) * rr), Math.round(o.y + Math.sin(a + t * 3) * rr), 2, 2); c.globalAlpha = 1; }, d);
    }
    e.later(0.62, () => { e.ring(o.x, o.y, { r0: 4, r1: 74, w: 5, col: '#c7b0ff', life: 0.5 }); e.flash('#c7b0ff', 0.4, 0.3); e.shake(7); e.burst({ x: o.x, y: o.y, n: 30, cols: COL.abyss, shape: 'shard', rot: true, speed: [50, 150], angle: ALL, life: [0.5, 1], size: [2, 3.6], drag: 1 }); });
  }
};

/* ---------------- 20: 무형검 (단계 4) — 앞선 검들의 효과가 섞인다 ---------------- */
const MIX = [p7, p10, p12, p14, p15, p17, p18, p19];
const p20: Fn = (e, o) => {
  if (!o.crit) {
    slash(e, o, ['#ffffff', '#fff6cf'], 5, -0.7);
    const a = MIX[Math.floor(Math.random() * MIX.length)], b = MIX[Math.floor(Math.random() * MIX.length)];
    a(e, { ...o, s: o.s * 0.7 }); if (b !== a) b(e, { ...o, s: o.s * 0.7 });
    return;
  }
  e.dim(0.5, 1.2);
  for (let i = 0; i < 3; i++) { // 흰빛의 큰 검기가 세 겹
    const ang = -0.9 + i * 0.55, L = 70;
    e.streak(o.x + Math.cos(ang) * L, o.y + Math.sin(ang) * L, o.x - Math.cos(ang) * L, o.y - Math.sin(ang) * L, { cols: ['#d8fff8', '#fff6cf'], w: 9, life: 0.5, bow: 0.15, delay: i * 0.09 });
  }
  for (let i = 0; i < 3; i++) e.ring(o.x, o.y, { r0: 4, r1: 80 + i * 8, w: 4, col: i % 2 ? '#fff6cf' : '#fff', life: 0.6, delay: 0.25 + i * 0.1 });
  e.burst({ x: o.x, y: o.y, n: 60, cols: COL.void, shape: 'star4', speed: [20, 150], angle: ALL, life: [0.8, 1.6], size: [1.6, 3.4], twinkle: true, drag: 0.7, delay: 0.25 });
  e.flash('#fff', 0.7, 0.45, 0.25); e.later(0.25, () => e.shake(9));
};

export const PRESETS: Fn[] = [p1, p2, p3, p4, p5, p6, p7, p8, p9, p10, p11, p12, p13, p14, p15, p16, p17, p18, p19, p20];

/** 검 번호(1~20)의 단계 그룹: 0 평범 · 1 색 · 2 이름 있는 검 · 3 시네마틱 · 4 무형검 */
export const tierOf = (kang: number) => (kang <= 5 ? 0 : kang <= 10 ? 1 : kang <= 15 ? 2 : kang <= 19 ? 3 : 4);
const SCALE = [1, 1.25, 1.55, 1.9, 2.3];

/** 타격 이펙트 재생. 치명타면 마무리 연출 + 화면 번쩍임 */
export function playHit(e: FxEngine, kang: number, crit: boolean, x = 80, y = 70) {
  const t = tierOf(kang), o: Opt = { x, y, s: SCALE[t] * (crit ? 1.15 : 1), t, crit };
  PRESETS[kang - 1](e, o);
  if (crit && kang !== 20) e.flash('#ffffff', 0.18 + t * 0.05, 0.16, 0.02);
  if (crit && t >= 2 && !(kang === 19 || kang === 18 || kang === 20)) e.dim(0.25 + t * 0.05, 0.6);
}
