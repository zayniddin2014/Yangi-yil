import React from 'react';
import { KEYBIND_LIST } from '../core/constants';
import type { HudSnapshot } from '../core/types';
import { Minimap } from './Minimap';

interface HudOverlayProps {
  hud: HudSnapshot;
  onToggleCamera: () => void;
  onToggleMusic: () => void;
  onToggleNight: () => void;
  onOpenWardrobe: () => void;
  onOpenGraphics: () => void;
  onOpenPause: () => void;
  onTogglePhoto: () => void;
  onRestart: () => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  onToggleCamera,
  onToggleMusic,
  onToggleNight,
  onOpenWardrobe,
  onOpenGraphics,
  onOpenPause,
  onTogglePhoto,
  onRestart,
}) => {
  if (hud.photoMode) {
    return (
      <button type="button" className="photo-mode-pill" onClick={onTogglePhoto}>
        Foto rejimi — chiqish: [P]
      </button>
    );
  }

  return (
    <>
      {/* Top-Left HUD */}
      <aside className="hud-top-left glass-panel">
        <h2 className="hud-title">🎄 Yangi yilingiz bilan!</h2>

        <div className="hud-stat-row">
          <span className="hud-stat-label">Sovg‘alar yetkazildi:</span>
          <span className="hud-stat-value">
            {hud.giftsDelivered}/{hud.giftsTotal}
          </span>
        </div>

        <div className="hud-stat-row">
          <span className="hud-stat-label">Pul:</span>
          <span className="hud-stat-value">
            {hud.money}$ • 🍭 {hud.sweets} • 🧸 {hud.toys} • 🥕 {hud.veggies}
          </span>
        </div>

        <div className="cookie-row" aria-label="Sovg‘a pechenyelari">
          {hud.houseDelivered.map((done, i) => (
            <span
              key={i}
              className={`cookie-icon ${done ? 'extinguished' : ''}`}
              title={`${i + 1}-uy`}
            >
              🍪
            </span>
          ))}
          <span className="cookie-count">
            {hud.giftsDelivered}/{hud.giftsTotal}
          </span>
        </div>

        <div className="hud-stat-row">
          <span className="hud-stat-label">Elflar:</span>
          <span className="hud-stat-value">{hud.elvesCount}</span>
        </div>

        <div className="hud-stat-row">
          <span className="hud-stat-label">Qor odam:</span>
          <span className="hud-stat-value">
            {hud.snowmenBuilt}/{hud.snowmenTotal}
          </span>
        </div>

        <div className="hud-stat-row">
          <span className="hud-stat-label">Fonarlar / Yulduzlar:</span>
          <span className="hud-stat-value">
            {hud.lampsLit}/{hud.lampsTotal} • {hud.collectiblesFound}/{hud.collectiblesTotal}
          </span>
        </div>

        <div className="hud-countdown">
          <span>Yangi yilga:</span>
          <span className="hud-countdown-time">{hud.countdownText}</span>
        </div>

        <div className="hud-badges-row">
          {hud.cocoaBoostRemaining > 0 && (
            <span className="hud-chip warm">☕ Tezlik +{Math.ceil(hud.cocoaBoostRemaining)}s</span>
          )}
          {hud.isStorm && <span className="hud-chip storm">🌨️ Qor bo‘roni</span>}
          {hud.onIce && <span className="hud-chip">⛸️ Muz maydoni</span>}
          {hud.onSkiSlope && <span className="hud-chip">⛷️ Chang‘i tepaligi</span>}
          {hud.isCrouching && <span className="hud-chip">Cho‘kkalagan</span>}
        </div>
      </aside>

      {/* Top-Right Controls */}
      <div className="hud-top-right">
        <div className="hud-btn-bar">
          <button type="button" className="hud-btn" onClick={onToggleCamera}>
            🎥 {hud.cameraLabel}
          </button>
          <button
            type="button"
            className={`hud-btn ${hud.musicPlaying ? 'active' : ''}`}
            onClick={onToggleMusic}
          >
            {hud.musicPlaying ? '🔊 Musiqa: ON' : '🔇 Musiqa: OFF'}
          </button>
          <button type="button" className="hud-btn" onClick={onToggleNight}>
            {hud.isNight ? '🌙 Tun' : '☀️ Kun'}
          </button>
          <button type="button" className="hud-btn" onClick={onOpenWardrobe}>
            🧥 Garderob
          </button>
          <button type="button" className="hud-btn" onClick={onOpenGraphics}>
            ⚙️ Grafika
          </button>
          <button type="button" className="hud-btn" onClick={onTogglePhoto}>
            📷 Foto
          </button>
          <button type="button" className="hud-btn" onClick={onOpenPause}>
            ⏸ Pauza
          </button>
        </div>
      </div>

      {/* Achievement Popup */}
      {hud.achievementPopup && (
        <div className="achievement-popup" role="status">
          <div className="achievement-badge">{hud.achievementPopup.icon}</div>
          <div>
            <div className="achievement-kicker">Yutuq ochildi!</div>
            <div className="achievement-title">{hud.achievementPopup.title}</div>
            <div className="achievement-desc">{hud.achievementPopup.desc}</div>
          </div>
        </div>
      )}

      {/* Snowball Charge Bar */}
      {hud.snowballCharge > 0.02 && (
        <div className="charge-bar-wrap">
          <div className="charge-bar-label">
            Qor to‘pi kuchi: {Math.round(hud.snowballCharge * 100)}%
          </div>
          <div className="charge-bar-track">
            <div
              className="charge-bar-fill"
              style={{ width: `${Math.round(hud.snowballCharge * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Fishing indicator */}
      {hud.fishingPhase !== 'idle' && (
        <div className={`fishing-panel ${hud.fishingPhase === 'bite' ? 'bite' : ''}`}>
          {hud.fishingPhase === 'bite'
            ? '🐟 ILINDI! Hoziroq [E] bosing!'
            : hud.fishingPhase === 'caught'
              ? '🎉 Ajoyib ov!'
              : '🎣 Baliq kutilmoqda...'}
        </div>
      )}

      {/* Gift Wrapping Mini-Animation */}
      {hud.giftWrap.active && (
        <div className="gift-wrap-banner">
          <div className="gift-wrap-icon">🎁</div>
          <div style={{ fontWeight: 700, fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
            {hud.giftWrap.houseName}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Sovg‘a o‘ralmoqda...
          </div>
          <div className="gift-wrap-track">
            <div
              className="gift-wrap-fill"
              style={{ width: `${Math.round(hud.giftWrap.progress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Contextual Interact Prompt */}
      {hud.prompt && !hud.giftWrap.active && (
        <div className="interact-prompt">
          <span className="prompt-key">{hud.prompt.key}</span>
          <span>{hud.prompt.label}</span>
        </div>
      )}

      {/* Bottom Toasts */}
      <div className="toast-stack">
        {hud.toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>

      {/* Bottom-left Alt hint */}
      <div className="alt-hint glass-panel">
        <span className="kbd">Alt</span> Tugmalar &bull; <span className="kbd">P</span> Foto &bull;{' '}
        <span className="kbd">Q</span> Qor to‘pi &bull; {hud.fps} FPS
      </div>

      {/* Corner Minimap */}
      <Minimap hud={hud} />

      {/* Alt Keybind Overlay */}
      {hud.altOverlayVisible && (
        <div className="alt-overlay">
          <div className="alt-overlay-card">
            <h2
              style={{
                margin: '0 0 14px',
                fontFamily: 'var(--font-display)',
                color: 'var(--accent-gold)',
                textAlign: 'center',
              }}
            >
              ⌨️ Boshqaruv Tugmalari
            </h2>
            <div className="keybind-grid">
              {KEYBIND_LIST.map((item) => (
                <div key={item.key} className="keybind-item">
                  <span className="kbd">{item.key}</span>
                  <span style={{ color: '#e6eef8', textAlign: 'right' }}>{item.action}</span>
                </div>
              ))}
            </div>
            <h3 style={{ margin: '16px 0 8px', color: 'var(--accent-gold)', textAlign: 'center' }}>
              💰 Pul qanday topiladi?
            </h3>
            <div style={{ color: '#e6eef8', lineHeight: 1.7 }}>
              <div>🎁 Uy eshigi oldida <span className="kbd">E</span> bosib sovg‘a yetkazing: <b>+10$</b></div>
              <div>🛒 Rasta oldida <span className="kbd">E</span> bosib xarid qiling: <b>5$</b></div>
              <div>☕ Kakao: 25 soniya tez yugurish</div>
              <div>🥕 Sabzavot rastasidan ovqat oling: <b>5$</b></div>
              <div>🦒 Hayvonot bog‘ida hayvon yonida <span className="kbd">F</span>: <b>+10$</b> (har biri daqiqada 1 marta)</div>
              <div>🍭 Elf yoki odam yonida <span className="kbd">G</span>: raqs tushib ergashadi</div>
              <div>🧸 O‘yinchog‘ingiz bo‘lsa, keyingi sovg‘aga <b>20$</b> (o‘yinchoq sarflanadi)</div>
              <div>💵 Hozirgi pulingiz: <b>{hud.money}$</b></div>
            </div>
          </div>
        </div>
      )}

      {/* Victory Banner */}
      {hud.victory && (
        <div className="modal-backdrop">
          <div className="victory-card">
            <div style={{ fontSize: '3rem' }}>🎆🎄🎆</div>
            <h1 className="victory-title">Yangi yil muborak!</h1>
            <p style={{ margin: '0 0 8px', color: 'var(--text-muted)' }}>
              Barcha 15 ta uyga sovg‘alar yetkazildi va 3 ta qor odam bezatildi!
            </p>
            <div className="victory-stats">
              <div className="victory-stat">
                <div className="victory-stat-num">{hud.giftsDelivered}/{hud.giftsTotal}</div>
                <div className="victory-stat-lbl">Sovg‘alar</div>
              </div>
              <div className="victory-stat">
                <div className="victory-stat-num">{hud.snowmenBuilt}/{hud.snowmenTotal}</div>
                <div className="victory-stat-lbl">Qor odamlar</div>
              </div>
              <div className="victory-stat">
                <div className="victory-stat-num">{hud.collectiblesFound}/{hud.collectiblesTotal}</div>
                <div className="victory-stat-lbl">Yulduzlar</div>
              </div>
            </div>
            <button type="button" className="primary-btn" onClick={onRestart}>
              🔄 Yana o‘ynash
            </button>
          </div>
        </div>
      )}
    </>
  );
};

