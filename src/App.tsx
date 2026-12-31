import React, { useEffect, useRef, useState } from 'react';
import { GameEngine } from './core/GameEngine';
import type { HudSnapshot } from './core/types';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { HudOverlay } from './ui/HudOverlay';
import { GraphicsModal, PauseModal, WardrobeModal } from './ui/Modals';

const GameView: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const engine = new GameEngine(host);
    engineRef.current = engine;
    const unsub = engine.events.on('hud:update', (snapshot) => {
      setHud(snapshot);
    });

    return () => {
      unsub();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className="game-root">
      <div ref={hostRef} className="game-canvas-host" />

      {hud && engineRef.current && (
        <>
          <HudOverlay
            hud={hud}
            onToggleCamera={() => engineRef.current?.toggleCameraMode()}
            onToggleMusic={() => engineRef.current?.toggleMusic()}
            onToggleNight={() => engineRef.current?.toggleNightMode()}
            onOpenWardrobe={() => engineRef.current?.setModal('wardrobe')}
            onOpenGraphics={() => engineRef.current?.setModal('graphics')}
            onOpenPause={() => engineRef.current?.setModal('pause')}
            onTogglePhoto={() => engineRef.current?.togglePhotoMode()}
            onRestart={() => engineRef.current?.restartGame()}
          />

          <WardrobeModal
            open={hud.activeModal === 'wardrobe'}
            wardrobe={hud.wardrobe}
            onChange={(slot, color) => engineRef.current?.setWardrobeColor(slot, color)}
            onClose={() => engineRef.current?.setModal('none')}
          />

          <GraphicsModal
            open={hud.activeModal === 'graphics'}
            preset={hud.graphicsPreset}
            fps={hud.fps}
            onSelect={(id) => engineRef.current?.applyGraphicsPreset(id)}
            onClose={() => engineRef.current?.setModal('none')}
          />

          <PauseModal
            open={hud.activeModal === 'pause'}
            hud={hud}
            onOpenWardrobe={() => engineRef.current?.setModal('wardrobe')}
            onOpenGraphics={() => engineRef.current?.setModal('graphics')}
            onRestart={() => engineRef.current?.restartGame()}
            onClose={() => engineRef.current?.setModal('none')}
          />
        </>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <GameView />
  </ErrorBoundary>
);

