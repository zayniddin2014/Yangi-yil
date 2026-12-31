import React, { useEffect, useRef } from 'react';
import { GRAPHICS_PRESETS, KEYBIND_LIST, WARDROBE_COLORS } from '../core/constants';
import type { GraphicsPresetId, HudSnapshot, WardrobeColorId, WardrobeState } from '../core/types';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

const NativeDialog: React.FC<ModalProps> = ({ open, title, onClose, children }) => {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const outside =
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom;
        if (outside) onClose();
      }}
      style={{
        padding: 0,
        border: 'none',
        background: 'transparent',
        maxWidth: 'min(560px, 94vw)',
        width: '100%',
        color: 'inherit',
        overscrollBehavior: 'contain',
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h1 id="modal-heading" className="modal-title">
            {title}
          </h1>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Yopish">
            ✕
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};

interface WardrobeModalProps {
  open: boolean;
  wardrobe: WardrobeState;
  onChange: (slot: keyof WardrobeState, color: WardrobeColorId) => void;
  onClose: () => void;
}

const COLOR_KEYS: WardrobeColorId[] = ['red', 'blue', 'green', 'gold'];

export const WardrobeModal: React.FC<WardrobeModalProps> = ({ open, wardrobe, onChange, onClose }) => {
  const renderRow = (slot: keyof WardrobeState, label: string) => (
    <div key={slot}>
      <div className="section-label">{label}</div>
      <div className="color-swatch-row">
        {COLOR_KEYS.map((cid) => {
          const info = WARDROBE_COLORS[cid];
          const selected = wardrobe[slot] === cid;
          return (
            <button
              key={cid}
              type="button"
              className={`swatch-btn ${selected ? 'selected' : ''}`}
              onClick={() => onChange(slot, cid)}
            >
              <span className="swatch-circle" style={{ background: info.css }} />
              <span>{info.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <NativeDialog open={open} title="🎅 Qorbobo Garderobi" onClose={onClose}>
      {renderRow('hat', 'Shlyapa rangi')}
      {renderRow('scarf', 'Sharf rangi')}
      {renderRow('sack', 'Sovg‘alar qopi rangi')}
    </NativeDialog>
  );
};

interface GraphicsModalProps {
  open: boolean;
  preset: GraphicsPresetId;
  fps: number;
  onSelect: (id: GraphicsPresetId) => void;
  onClose: () => void;
}

export const GraphicsModal: React.FC<GraphicsModalProps> = ({ open, preset, fps, onSelect, onClose }) => (
  <NativeDialog open={open} title="⚙️ Grafika sozlamalari" onClose={onClose}>
    <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
      Joriy tezlik: <strong style={{ color: 'var(--accent-gold)' }}>{fps} FPS</strong>. Qor zarralari, soyalar va chiroqlar dinamik moslashadi.
    </p>
    <div className="preset-row">
      {(['high', 'medium', 'low'] as GraphicsPresetId[]).map((id) => {
        const cfg = GRAPHICS_PRESETS[id];
        return (
          <button
            key={id}
            type="button"
            className={`preset-btn ${preset === id ? 'selected' : ''}`}
            onClick={() => onSelect(id)}
          >
            <div className="preset-name">{cfg.label}</div>
            <div className="preset-desc">{cfg.desc}</div>
          </button>
        );
      })}
    </div>
  </NativeDialog>
);

interface PauseModalProps {
  open: boolean;
  hud: HudSnapshot;
  onOpenWardrobe: () => void;
  onOpenGraphics: () => void;
  onRestart: () => void;
  onClose: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  open,
  hud,
  onOpenWardrobe,
  onOpenGraphics,
  onRestart,
  onClose,
}) => (
  <NativeDialog open={open} title="⏸ Pauza va Boshqaruv" onClose={onClose}>
    <div className="keybind-grid">
      {KEYBIND_LIST.map((item) => (
        <div key={item.key} className="keybind-item">
          <span className="kbd">{item.key}</span>
          <span style={{ color: 'var(--text-muted)', textAlign: 'right' }}>{item.action}</span>
        </div>
      ))}
    </div>

    <div className="section-label">Statistika</div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 18 }}>
      <div className="victory-stat">
        <div className="victory-stat-num">{hud.collectiblesFound}/{hud.collectiblesTotal}</div>
        <div className="victory-stat-lbl">Yulduz va sovg‘alar</div>
      </div>
      <div className="victory-stat">
        <div className="victory-stat-num">{hud.lampsLit}/{hud.lampsTotal}</div>
        <div className="victory-stat-lbl">Yonilgan fonarlar</div>
      </div>
      <div className="victory-stat">
        <div className="victory-stat-num">{hud.fishCaught}</div>
        <div className="victory-stat-lbl">Tutilgan baliqlar</div>
      </div>
    </div>

    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="hud-btn" onClick={onOpenWardrobe}>
          🧥 Garderob
        </button>
        <button type="button" className="hud-btn" onClick={onOpenGraphics}>
          ⚙️ Grafika
        </button>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="hud-btn" onClick={onRestart}>
          🔄 Qayta boshlash
        </button>
        <button type="button" className="primary-btn" style={{ padding: '8px 20px', fontSize: '0.9rem' }} onClick={onClose}>
          Davom etish
        </button>
      </div>
    </div>
  </NativeDialog>
);

