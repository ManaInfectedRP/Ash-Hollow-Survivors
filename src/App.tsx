import { useEffect, useRef } from 'react';
import { createGame } from './game/main';
import { Title } from './components/Title';
import { Hud } from './components/Hud';
import { LevelUp } from './components/LevelUp';
import { Pause } from './components/Pause';
import { GameOver } from './components/GameOver';
import { TouchStick } from './components/TouchStick';
import { AchievementPopup } from './components/Achievements';
import { CheatMenu } from './components/CheatMenu';

function PhaserGame() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const game = createGame(ref.current!);
    return () => game.destroy(true);
  }, []);
  return <div ref={ref} className="game-root" />;
}

export default function App() {
  return (
    <div className="app">
      <PhaserGame />
      <div className="vignette" />
      <TouchStick />
      <Hud />
      <LevelUp />
      <Pause />
      <GameOver />
      <Title />
      <AchievementPopup />
      <CheatMenu />
    </div>
  );
}
