/**
 * 레이드 타격 이펙트 엔진 (2D 캔버스).
 * 160×160 작은 캔버스에 그려서 CSS로 키운다 → 도트가 굵게 보인다.
 * 이펙트가 살아 있는 동안만 프레임을 돌리고, 끝나면 멈춘다. 120Hz 화면에서도 60fps까지만 그린다.
 */
export const W = 160;

export type Shape = 'sq' | 'line' | 'leaf' | 'petal' | 'star4' | 'shard' | 'drop';

export interface BurstOpts {
  x: number; y: number; n: number; cols: string[];
  /** 속도 범위(px/s) */ speed?: [number, number];
  /** 방향 범위(라디안, 0=오른쪽, -π/2=위) */ angle?: [number, number];
  life?: [number, number]; size?: [number, number]; endSize?: number;
  /** 중력(+는 아래로) */ g?: number; drag?: number; shape?: Shape;
  rot?: boolean; spin?: number; sway?: number; twinkle?: boolean; delay?: number;
  /** 위치 흩뿌림 반경 */ spread?: number;
}

interface P {
  x: number; y: number; vx: number; vy: number; g: number; drag: number;
  age: number; life: number; size: number; end: number; col: string; shape: Shape;
  rot: number; vr: number; sway: number; ph: number; twinkle: boolean; delay: number;
}

type Draw = (c: CanvasRenderingContext2D, t: number) => void;
interface Eff { age: number; life: number; delay: number; z: number; draw: Draw }

export interface Hooks { shake: (px: number) => void }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export class FxEngine {
  readonly c: CanvasRenderingContext2D;
  /** 폰 등 가벼운 모드면 입자 수를 줄인다 */
  q: number;
  private ps: P[] = [];
  private fx: Eff[] = [];
  private timers: { t: number; fn: () => void }[] = [];
  private raf = 0;
  private last = 0;
  private MAX: number;

  constructor(private cv: HTMLCanvasElement, private hooks: Hooks, low: boolean) {
    cv.width = W; cv.height = W;
    this.c = cv.getContext('2d')!;
    this.c.imageSmoothingEnabled = false;
    this.q = low ? 0.55 : 1;
    this.MAX = low ? 140 : 320;
  }

  destroy() { cancelAnimationFrame(this.raf); this.raf = 0; this.ps = []; this.fx = []; this.timers = []; }
  shake(px: number) { this.hooks.shake(px); }
  /** 몇 초 뒤에 실행 */
  later(sec: number, fn: () => void) { this.timers.push({ t: sec, fn }); this.kick(); }

  // ---------- 기본 부품 ----------
  burst(o: BurstOpts) {
    const n = Math.max(1, Math.round(o.n * this.q));
    const [s0, s1] = o.speed ?? [20, 60], [a0, a1] = o.angle ?? [0, Math.PI * 2];
    const [l0, l1] = o.life ?? [0.4, 0.8], [z0, z1] = o.size ?? [1.5, 3];
    for (let i = 0; i < n && this.ps.length < this.MAX; i++) {
      const a = rnd(a0, a1), sp = rnd(s0, s1), sz = rnd(z0, z1), r = o.spread ? rnd(0, o.spread) : 0, ra = rnd(0, 6.28);
      this.ps.push({
        x: o.x + Math.cos(ra) * r, y: o.y + Math.sin(ra) * r, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        g: o.g ?? 0, drag: o.drag ?? 0, age: 0, life: rnd(l0, l1), size: sz, end: o.endSize ?? 0, col: pick(o.cols),
        shape: o.shape ?? 'sq', rot: o.rot ? rnd(0, 6.28) : Math.atan2(sp * Math.sin(a), sp * Math.cos(a)),
        vr: (o.spin ?? 0) * rnd(0.6, 1.4) * (Math.random() < 0.5 ? -1 : 1), sway: o.sway ?? 0, ph: rnd(0, 6.28),
        twinkle: !!o.twinkle, delay: o.delay ?? 0,
      });
    }
    this.kick();
  }

  /** 직접 그리는 이펙트. draw(c, t) 의 t는 0→1 진행도 */
  eff(life: number, draw: Draw, delay = 0, z = 3) { this.fx.push({ age: 0, life, delay, z, draw }); this.kick(); }

  /** 한 번 그어지는 궤적 (곡선 가능). 앞이 먼저 나타나고 뒤부터 사라진다 */
  streak(x0: number, y0: number, x1: number, y1: number, o: { cols: string[]; w?: number; life?: number; bow?: number; delay?: number; core?: boolean }) {
    const w = o.w ?? 5, bow = o.bow ?? 0.2, mx = (x0 + x1) / 2 - (y1 - y0) * bow, my = (y0 + y1) / 2 + (x1 - x0) * bow;
    this.eff(o.life ?? 0.32, (c, t) => {
      const head = Math.min(1, t / 0.3), tail = Math.max(0, (t - 0.25) / 0.75);
      const N = 16;
      c.lineCap = 'butt'; c.lineJoin = 'round';
      for (let layer = 0; layer < 3; layer++) {
        const col = layer === 0 ? o.cols[0] : layer === 1 ? (o.cols[1] ?? o.cols[0]) : '#fff';
        if (layer === 2 && o.core === false) break;
        const k = layer === 0 ? 1 : layer === 1 ? 0.6 : 0.28;
        for (let i = 0; i < N; i++) {
          const u0 = (i / N) * head, u1 = ((i + 1) / N) * head;
          if (u1 < tail) continue;
          const bz = (u: number) => [(1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * mx + u * u * x1, (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * my + u * u * y1];
          const [ax, ay] = bz(u0), [bx, by] = bz(u1);
          c.globalAlpha = Math.max(0, 1 - tail * 0.9) * (0.35 + 0.65 * (i / N));
          c.strokeStyle = col; c.lineWidth = Math.max(1, w * k * (0.35 + 0.65 * Math.sin(Math.PI * ((i + 0.5) / N))));
          c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
        }
      }
      c.globalAlpha = 1;
    }, o.delay ?? 0);
  }

  /** 점 목록을 따라 그어지는 궤적 (8자, 번개, 물결) */
  poly(pts: [number, number][], o: { cols: string[]; w?: number; life?: number; delay?: number; core?: boolean }) {
    const w = o.w ?? 3;
    this.eff(o.life ?? 0.4, (c, t) => {
      const head = Math.min(1, t / 0.4), tail = Math.max(0, (t - 0.3) / 0.7), n = pts.length - 1;
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (let layer = 0; layer < 3; layer++) {
        if (layer === 2 && o.core === false) break;
        c.strokeStyle = layer === 0 ? o.cols[0] : layer === 1 ? (o.cols[1] ?? o.cols[0]) : '#fff';
        c.lineWidth = Math.max(1, w * (layer === 0 ? 1 : layer === 1 ? 0.6 : 0.3));
        c.globalAlpha = Math.max(0, 1 - tail);
        c.beginPath();
        let started = false;
        for (let i = 0; i <= n; i++) {
          const u = i / n; if (u > head || u < tail * 0.9) continue;
          if (!started) { c.moveTo(pts[i][0], pts[i][1]); started = true; } else c.lineTo(pts[i][0], pts[i][1]);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
    }, o.delay ?? 0);
  }

  ring(x: number, y: number, o: { r0: number; r1: number; life?: number; w?: number; col: string; sy?: number; delay?: number }) {
    this.eff(o.life ?? 0.4, (c, t) => {
      const r = o.r0 + (o.r1 - o.r0) * (1 - (1 - t) * (1 - t));
      c.globalAlpha = 1 - t; c.strokeStyle = o.col; c.lineWidth = Math.max(1, (o.w ?? 3) * (1 - t * 0.7));
      c.beginPath(); c.ellipse(x, y, r, r * (o.sy ?? 1), 0, 0, 6.2832); c.stroke(); c.globalAlpha = 1;
    }, o.delay ?? 0);
  }

  /** 기둥(불기둥·용암 분출·빛줄기). 위로 갈수록 가늘고, 줄마다 흔들려 불길처럼 보인다 */
  pillar(x: number, y: number, o: { w: number; h: number; cols: string[]; life?: number; delay?: number; down?: boolean }) {
    this.eff(o.life ?? 0.7, (c, t) => {
      const grow = Math.min(1, t / 0.15), a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4, base = o.w * (1 - t * 0.45), h = o.h * grow, ROW = 4;
      c.globalAlpha = a;
      for (let ry = 0; ry < h; ry += ROW) {
        const f = ry / o.h, w = base * (1 - f * 0.55) + Math.round(rnd(-2, 2)), yy = Math.round(o.down ? y + ry : y - ry - ROW);
        c.fillStyle = o.cols[0]; c.fillRect(Math.round(x - w / 2), yy, Math.round(w), ROW);
        c.fillStyle = o.cols[1] ?? o.cols[0]; c.fillRect(Math.round(x - w * 0.34), yy, Math.round(w * 0.68), ROW);
        c.fillStyle = '#fff'; c.fillRect(Math.round(x - w * 0.14), yy, Math.max(1, Math.round(w * 0.28)), ROW);
      }
      c.globalAlpha = 1;
    }, o.delay ?? 0);
  }

  flash(col: string, a: number, life: number, delay = 0) {
    this.eff(life, (c, t) => { c.globalAlpha = a * (1 - t); c.fillStyle = col; c.fillRect(0, 0, W, W); c.globalAlpha = 1; }, delay, 9);
  }
  /** 화면을 어둡게 (맨 아래에 깔린다) */
  dim(a: number, life: number, delay = 0) {
    this.eff(life, (c, t) => {
      const k = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
      c.globalAlpha = a * k; c.fillStyle = '#05030f'; c.fillRect(0, 0, W, W); c.globalAlpha = 1;
    }, delay, 0);
  }

  // ---------- 루프 ----------
  private kick() {
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  }

  private frame = (now: number) => {
    this.raf = 0;
    const ms = now - this.last;
    if (ms < 14) { this.raf = requestAnimationFrame(this.frame); return; } // 60fps 제한
    this.last = now;
    const dt = Math.min(0.05, ms / 1000);
    const c = this.c;
    c.clearRect(0, 0, W, W);

    for (const t of this.timers) t.t -= dt;
    const due = this.timers.filter((t) => t.t <= 0);
    if (due.length) { this.timers = this.timers.filter((t) => t.t > 0); due.forEach((t) => t.fn()); }

    for (const f of this.fx) { if (f.delay > 0) f.delay -= dt; else f.age += dt; }
    this.fx = this.fx.filter((f) => f.age < f.life);
    for (const f of [...this.fx].sort((a, b) => a.z - b.z)) if (f.delay <= 0 && f.z < 5) f.draw(c, f.age / f.life);

    for (const p of this.ps) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.age += dt;
      if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; }
      p.vy += p.g * dt;
      p.x += (p.vx + (p.sway ? Math.sin(p.age * 6 + p.ph) * p.sway : 0)) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    this.ps = this.ps.filter((p) => p.age < p.life);
    for (const p of this.ps) if (p.delay <= 0) this.drawP(c, p);

    for (const f of this.fx) if (f.delay <= 0 && f.z >= 5) f.draw(c, f.age / f.life);

    if (this.fx.length || this.ps.length || this.timers.length) this.raf = requestAnimationFrame(this.frame);
    else c.clearRect(0, 0, W, W);
  };

  private drawP(c: CanvasRenderingContext2D, p: P) {
    const u = p.age / p.life, s = Math.max(0.8, p.size + (p.end - p.size) * u);
    c.globalAlpha = p.twinkle ? 0.4 + 0.6 * Math.abs(Math.sin(p.age * 14 + p.ph)) * (1 - u * 0.5) : Math.min(1, (1 - u) * 2.2);
    c.fillStyle = p.col; c.strokeStyle = p.col;
    const x = Math.round(p.x), y = Math.round(p.y);
    switch (p.shape) {
      case 'sq': { const z = Math.ceil(s); c.fillRect(x - (z >> 1), y - (z >> 1), z, z); break; }
      case 'drop': c.beginPath(); c.arc(x, y, s * 0.55, 0, 6.2832); c.fill(); break;
      case 'line': {
        const a = Math.atan2(p.vy, p.vx), L = s * 2.4;
        c.lineWidth = Math.max(1, s * 0.45); c.beginPath(); c.moveTo(x, y); c.lineTo(x - Math.cos(a) * L, y - Math.sin(a) * L); c.stroke(); break;
      }
      default: {
        c.save(); c.translate(x, y); c.rotate(p.rot);
        if (p.shape === 'leaf') c.fillRect(-s, -Math.max(0.5, s * 0.3), s * 2, Math.max(1, s * 0.7));
        else if (p.shape === 'petal') { c.beginPath(); c.ellipse(0, 0, s * 1.2, s * 0.6, 0, 0, 6.2832); c.fill(); }
        else if (p.shape === 'star4') { c.fillRect(-s * 1.4, -0.5, s * 2.8, 1); c.fillRect(-0.5, -s * 1.4, 1, s * 2.8); c.fillRect(-1, -1, 2, 2); }
        else if (p.shape === 'shard') { c.beginPath(); c.moveTo(0, -s * 1.5); c.lineTo(s * 0.55, 0); c.lineTo(0, s * 1.5); c.lineTo(-s * 0.55, 0); c.closePath(); c.fill(); }
        c.restore();
      }
    }
    c.globalAlpha = 1;
  }
}
