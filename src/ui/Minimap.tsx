import React, { useEffect, useRef } from 'react';
import type { HudSnapshot } from '../core/types';

interface MinimapProps {
  hud: HudSnapshot;
}

export const Minimap: React.FC<MinimapProps> = ({ hud }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const scale = w / 280;
    const toX = (wx: number) => w / 2 + wx * scale;
    const toY = (wz: number) => h / 2 + wz * scale;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = hud.isNight ? '#0e1b30' : '#cfe3f5';
    ctx.fillRect(0, 0, w, h);

    // Roads
    ctx.strokeStyle = hud.isNight ? 'rgba(130, 155, 190, 0.35)' : 'rgba(65, 80, 100, 0.32)';
    ctx.lineWidth = 7;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(toX(0), toY(side * 38));
      ctx.lineTo(toX(0), toY(side * 108));
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(toX(0), toY(0), 38 * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(toX(0), toY(0), 108 * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#69db7c';
    ctx.fillRect(toX(41), toY(49), 28 * scale, 22 * scale);

    // Entities
    for (const item of hud.minimapItems) {
      const ix = toX(item.x);
      const iy = toY(item.z);
      if (item.kind === 'tree') {
        ctx.fillStyle = '#2dc653';
        ctx.beginPath();
        ctx.arc(ix, iy, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'rink') {
        ctx.fillStyle = 'rgba(103, 209, 255, 0.5)';
        ctx.fillRect(ix - 8, iy - 6, 16, 12);
      } else if (item.kind === 'fishing') {
        ctx.fillStyle = 'rgba(30, 120, 200, 0.55)';
        ctx.beginPath();
        ctx.arc(ix, iy, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'ski') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.fillRect(ix - 5, iy - 12, 10, 24);
      } else if (item.kind === 'house') {
        ctx.fillStyle = '#f7c948';
        ctx.fillRect(ix - 4, iy - 4, 8, 8);
      } else if (item.kind === 'house-done') {
        ctx.fillStyle = '#2dc653';
        ctx.fillRect(ix - 3, iy - 3, 6, 6);
      } else if (item.kind === 'snowman') {
        ctx.fillStyle = '#67d1ff';
        ctx.beginPath();
        ctx.arc(ix, iy, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'snowman-done') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ix, iy, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'collectible') {
        ctx.fillStyle = '#ff9f1c';
        ctx.beginPath();
        ctx.arc(ix, iy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'ferris' || item.kind === 'carousel') {
        ctx.fillStyle = '#ff595e';
        ctx.beginPath();
        ctx.arc(ix, iy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Santa arrow marker
    const px = toX(hud.playerX);
    const py = toY(hud.playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-hud.playerYaw + Math.PI);
    ctx.fillStyle = '#e63946';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud]);

  return (
    <div className="minimap-wrap glass-panel">
      <canvas ref={canvasRef} width={144} height={144} className="minimap-canvas" />
      <div className="minimap-legend">
        <span>
          <i className="legend-dot" style={{ background: '#f7c948' }} />Uy
        </span>
        <span>
          <i className="legend-dot" style={{ background: '#67d1ff' }} />Qor odam
        </span>
        <span>
          <i className="legend-dot" style={{ background: '#e63946' }} />Santa
        </span>
      </div>
    </div>
  );
};

