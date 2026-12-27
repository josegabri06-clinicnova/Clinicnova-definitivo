import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { Check } from 'lucide-react';

const unit = (value: number) => Math.min(1, Math.max(0, value));

export default function Scene() {
  const scene = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const root = scene.current!;
    const sequence = canvas.current!;
    const ctx = sequence.getContext('2d');
    const stage = root.parentElement!;
    const compact = matchMedia('(max-width: 899px), (max-height: 640px)');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const frames = new Map<number, HTMLImageElement>();
    let raf = 0, last = -1, disposed = false;
    function load(i: number) {
      if (!ctx || connection?.saveData || i < 1 || i > 32 || frames.has(i)) return;
      const image = new window.Image();
      frames.set(i, image);
      image.decoding = 'async';
      image.onload = schedule;
      image.src = '/escena/giro-' + String(i).padStart(2, '0') + '.webp';
    }
    function draw() {
      raf = 0;
      const { top, bottom } = stage.getBoundingClientRect();
      if (bottom < 0 || top > window.innerHeight) return;
      const progress = reduce.matches ? 0 : unit(-top / (compact.matches ? root.offsetHeight * 1.24 : root.offsetHeight));
      root.style.setProperty('--cn-p', String(progress));
      stage.style.setProperty('--cn-fade', String(compact.matches ? 1 : 1 - unit((progress - .18) * 1.8)));
      const target = Math.round(progress * 32);
      if (!target) {
        sequence.classList.remove('cn-ready');
        last = 0;
        return;
      }
      // Prioriza el ángulo visible y sus próximos vecinos. Nunca se espera por la serie completa.
      for (let d=0; d<5; d++) { load(target+d); load(target-d); }
      let closest = 0;
      for (const [i, image] of frames) {
        if (image.complete && image.naturalWidth && Math.abs(i-target) < Math.abs(closest-target)) closest = i;
      }
      if (!closest || !ctx || closest === last) return;
      ctx.clearRect(0,0,640,640);
      ctx.drawImage(frames.get(closest)!,0,0,640,640);
      sequence.classList.add('cn-ready');
      last = closest;
    }
    function schedule() {
      if (!disposed && !raf) raf = requestAnimationFrame(draw);
    }
    function pointer(event: PointerEvent) {
      if (event.pointerType !== 'mouse' || reduce.matches || compact.matches) return;
      root.style.setProperty('--cn-x', (event.clientX / innerWidth - .5) * 22 + 'px');
      root.style.setProperty('--cn-y', (event.clientY / innerHeight - .5) * 18 + 'px');
    }
    schedule();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, { passive:true });
    stage.addEventListener('pointermove', pointer);
    reduce.addEventListener('change', schedule);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
      stage.removeEventListener('pointermove', pointer);
      reduce.removeEventListener('change', schedule);
      frames.clear();
    };
  }, []);
  return <div ref={scene} className="cn-scene" aria-hidden="true">
    <div className="cn-width cn-field">
      <div className="cn-world">
        <div className="cn-orbit cn-outer"><i/></div><div className="cn-orbit cn-inner"><i/></div>
        <span className="cn-pearl cn-p1"/><span className="cn-pearl cn-p2"/>
        <div className="cn-book">
          <canvas width={640} height={640} ref={canvas}/>
          <Image unoptimized fetchPriority="high" loading="eager" src="/escena/agenda.webp" width={1200} height={1200} alt=""/>
        </div>
        {['cruz','mensaje','reloj'].map(layer => <div key={layer} className={'cn-piece cn-' + layer}>
          <Image unoptimized loading="lazy" decoding="async" src={'/escena/'+layer+'.webp'} width={512} height={512} alt=""/>
        </div>)}
        <div className="cn-toast">
          <span><Check size={21} strokeWidth={3}/></span>
          <div><strong>Cita recuperada</strong><small>Lunes · 11:30 – 12:15</small></div>
        </div>
      </div>
    </div>
  </div>;
}
