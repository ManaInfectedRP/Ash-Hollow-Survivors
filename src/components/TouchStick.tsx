import { useRef, useState } from 'react';
import { stick } from '../game/bus';
import { useGame } from '../stores/game';

/** A floating joystick: put a finger down anywhere and drag. */
export function TouchStick() {
  const screen = useGame((s) => s.screen);
  const [base, setBase] = useState<{ x: number; y: number } | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const id = useRef<number | null>(null);
  const R = 46;
  if (screen !== 'playing') {
    if (stick.active) stick.active = false;
    return null;
  }
  const end = () => {
    id.current = null;
    stick.active = false;
    stick.x = stick.y = 0;
    setBase(null);
  };
  return (
    <div
      className="stick-layer"
      onPointerDown={(e) => {
        if (id.current !== null || e.pointerType === 'mouse') return;
        id.current = e.pointerId;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        setBase({ x: e.clientX, y: e.clientY });
        setKnob({ x: 0, y: 0 });
        stick.active = true;
        stick.x = stick.y = 0;
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== id.current || !base) return;
        let dx = e.clientX - base.x;
        let dy = e.clientY - base.y;
        const l = Math.hypot(dx, dy);
        if (l > R) {
          dx = (dx / l) * R;
          dy = (dy / l) * R;
        }
        setKnob({ x: dx, y: dy });
        stick.x = dx / R;
        stick.y = dy / R;
      }}
      onPointerUp={(e) => e.pointerId === id.current && end()}
      onPointerCancel={(e) => e.pointerId === id.current && end()}
    >
      {base && (
        <div className="stick" style={{ left: base.x, top: base.y }}>
          <div className="knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
        </div>
      )}
    </div>
  );
}
