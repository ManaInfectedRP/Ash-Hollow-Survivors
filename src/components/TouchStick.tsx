import { useEffect, useRef, useState } from 'react';
import { stick } from '../game/bus';
import { toLocal } from '../fakeLandscape';
import { useGame } from '../stores/game';

const RADIUS = 52;
const touchDevice = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/**
 * Floating joystick, laid out like the other Ash & Hollow games: it appears wherever the thumb lands in
 * the bottom-left zone, and a faint ring marks its resting place.
 */
export function TouchStick() {
  const screen = useGame((s) => s.screen);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const id = useRef<number | null>(null);
  const playing = screen === 'playing';

  // a level-up, chest or pause can pop up while a finger is down: that finger's release never reaches
  // the (now hidden) zone, so forget it – otherwise the stick would ignore every later touch
  useEffect(() => {
    if (playing) return;
    id.current = null;
    stick.active = false;
    stick.x = stick.y = 0;
    setOrigin(null);
    setKnob({ x: 0, y: 0 });
  }, [playing]);

  if (!playing) return null;

  const move = (clientX: number, clientY: number, o: { x: number; y: number }) => {
    // in the app's own frame, so the stick still points the right way when landscape is faked
    const p = toLocal(clientX, clientY);
    let dx = p.x - o.x;
    let dy = p.y - o.y;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    setKnob({ x: dx, y: dy });
    stick.x = dx / RADIUS;
    stick.y = dy / RADIUS;
  };
  const end = () => {
    id.current = null;
    stick.active = false;
    stick.x = stick.y = 0;
    setOrigin(null);
    setKnob({ x: 0, y: 0 });
  };

  return (
    <div
      className="joy-zone"
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return;
        // a second finger while one steers is ignored
        if (id.current !== null && stick.active) return;
        id.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* capture is a nicety: never let it break the stick */
        }
        const o = toLocal(e.clientX, e.clientY);
        setOrigin(o);
        stick.active = true;
        move(e.clientX, e.clientY, o);
      }}
      onPointerMove={(e) => e.pointerId === id.current && origin && move(e.clientX, e.clientY, origin)}
      onPointerUp={(e) => e.pointerId === id.current && end()}
      onPointerCancel={(e) => e.pointerId === id.current && end()}
      onLostPointerCapture={(e) => e.pointerId === id.current && end()}
    >
      {origin ? (
        <div className="joy-base" style={{ left: origin.x, top: origin.y }}>
          <div className="joy-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
        </div>
      ) : (
        touchDevice && <div className="joy-hint" />
      )}
    </div>
  );
}
