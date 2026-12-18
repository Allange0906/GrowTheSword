import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { FxEngine } from './engine';
import { playHit } from './presets';

export interface FxHandle { play: (kang: number, crit: boolean) => void }
interface Props { onShake: (px: number) => void }

/** 폰 등 가벼운 모드: 화면이 작거나 CPU 코어가 적으면 입자 수를 줄인다 */
const isLow = () => (navigator.hardwareConcurrency ?? 8) <= 4 || matchMedia('(pointer:coarse)').matches;

/** 보스 위에 얹는 이펙트 캔버스. 이펙트가 없을 땐 그리지 않는다 */
const FxCanvas = forwardRef<FxHandle, Props>(function FxCanvas({ onShake }, ref) {
  const cv = useRef<HTMLCanvasElement>(null);
  const eng = useRef<FxEngine | null>(null);
  const shake = useRef(onShake);
  shake.current = onShake;

  useEffect(() => {
    if (!cv.current) return;
    eng.current = new FxEngine(cv.current, { shake: (px) => shake.current(px) }, isLow());
    return () => { eng.current?.destroy(); eng.current = null; };
  }, []);

  useImperativeHandle(ref, () => ({
    play: (kang, crit) => { if (eng.current) playHit(eng.current, kang, crit); },
  }), []);

  return <canvas ref={cv} className="rd-canvas" aria-hidden="true" />;
});
export default FxCanvas;
