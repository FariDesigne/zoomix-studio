import React, { useEffect, useRef } from 'react';
import {
  Ban,
  Circle,
  Crosshair,
  Disc,
  Hand,
  Monitor,
  MousePointer,
  MousePointer2,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  ClickEffectMode,
  ClickEffectVariant,
  CursorCategory,
  CursorConfig,
  CursorStyleId,
} from '../types/studio';
import { playClickSoundEffect } from '../utils/clickSound';
import {
  CURSOR_STYLE_PRESETS,
  CursorStylePresetMeta,
  drawCursorEffectsOnCanvas,
  drawCustomCursorOnCanvas,
} from '../utils/cursorRenderer';
import { CURSOR_COLOR_SWATCHES } from '../utils/presets';

interface CursorStudioPanelProps {
  t: Translations;
  cursor: CursorConfig;
  onUpdateCursor: (patch: Partial<CursorConfig>) => void;
  showInteractivePreview?: boolean;
  isDesktopApp?: boolean;
}

const CursorGlyphPreview: React.FC<{ preset: CursorStylePresetMeta }> = ({ preset }) => {
  if (preset.kind === 'system') {
    return (
      <div className="flex flex-col items-center gap-0.5 text-[#CBD5E1]">
        <Monitor className="w-4 h-4" />
        <span className="text-[9px] font-medium leading-none">OS</span>
      </div>
    );
  }

  if (preset.kind === 'dot') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6">
        <circle
          cx="14"
          cy="14"
          r="7"
          fill={preset.hollow ? 'transparent' : preset.fill}
          stroke={preset.hollow ? preset.fill : preset.stroke}
          strokeWidth="2.2"
        />
        {preset.id === 'dot-cross' && (
          <path d="M4 14h20M14 4v20" stroke={preset.stroke} strokeWidth="1.6" />
        )}
      </svg>
    );
  }

  if (preset.kind === 'hand') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6">
        <path
          d="M12 4v9h-2.5L7 15l4 7h8.5l1.5-8-2-1.2-2-.6-2-.3V4a1.5 1.5 0 0 0-3 0Z"
          fill={preset.fill}
          stroke={preset.stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (preset.kind === 'modern') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6">
        <path
          d="M6 4 Q7.5 16 10.5 23 Q14.5 17.5 16.5 16.2 Q20 14.8 24 13 Z"
          fill={preset.fill}
          stroke={preset.stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 28 28" className="w-6 h-6">
      <path
        d="M7 4 L7 22 L11.4 17.8 L14.8 24.5 L17.4 23.2 L14 16.5 L20 16.5 Z"
        fill={preset.hollow ? 'transparent' : preset.fill}
        stroke={preset.stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {preset.shaded && preset.accent && (
        <path d="M7 4 L14 16.5 L20 16.5 Z" fill={preset.accent} opacity="0.65" />
      )}
    </svg>
  );
};

export const CursorStudioPanel: React.FC<CursorStudioPanelProps> = ({
  t,
  cursor,
  onUpdateCursor,
  showInteractivePreview = false,
  isDesktopApp = false,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 0.48, y: 0.52 });
  const lastClickAtRef = useRef<number>(-10_000);
  const lastMovedAtRef = useRef<number>(performance.now());
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;
  const lastCustomStyleRef = useRef<CursorStyleId>(
    cursor.cursorStyle === 'system' ? 'arrow-black' : cursor.cursorStyle
  );
  if (cursor.cursorStyle !== 'system') {
    lastCustomStyleRef.current = cursor.cursorStyle;
  }
  const isMergeMode = cursor.cursorStyle === 'system';

  useEffect(() => {
    if (!showInteractivePreview) return;
    let rafId = 0;

    const drawLoop = (now: number) => {
      const canvas = previewCanvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(240, Math.round(rect.width * dpr));
        const h = Math.max(88, Math.round(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);

          // Subtle technical dot grid
          ctx.fillStyle = '#090B10';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
          const step = 18 * dpr;
          for (let gx = step; gx < w; gx += step) {
            for (let gy = step; gy < h; gy += step) {
              ctx.fillRect(gx, gy, 1.2 * dpr, 1.2 * dpr);
            }
          }

          const cfg = cursorRef.current;
          const idleSec = (now - lastMovedAtRef.current) / 1000;
          let alpha = 1;
          if (cfg.hideWhenIdle && idleSec > 1.8) {
            alpha = Math.max(0.08, 1 - (idleSec - 1.8) / 0.35);
          }

          const elapsedClick = (now - lastClickAtRef.current) / 1000;
          const rippleProgress =
            elapsedClick >= 0 && elapsedClick <= 0.6 ? elapsedClick / 0.6 : null;

          const cx = pointerPosRef.current.x * w;
          const cy = pointerPosRef.current.y * h;
          const scaleToRef = dpr * 0.72;

          drawCursorEffectsOnCanvas({
            ctx,
            cx,
            cy,
            scaleToRef,
            cursor: cfg,
            rippleProgress,
            alpha,
          });

          if (cfg.cursorStyle !== 'system') {
            drawCustomCursorOnCanvas(
              ctx,
              cx,
              cy,
              cfg.cursorStyle,
              cfg.cursorSize,
              scaleToRef,
              alpha
            );
          }
        }
      }
      rafId = requestAnimationFrame(drawLoop);
    };

    rafId = requestAnimationFrame(drawLoop);
    return () => cancelAnimationFrame(rafId);
  }, [showInteractivePreview]);

  const categories: { id: CursorCategory; label: string; icon: React.ReactNode }[] = [
    { id: 'classic', label: t.cursorCatClassic, icon: <MousePointer className="w-3.5 h-3.5" /> },
    { id: 'modern', label: t.cursorCatModern, icon: <MousePointer2 className="w-3.5 h-3.5" /> },
    { id: 'hand', label: t.cursorCatHand, icon: <Hand className="w-3.5 h-3.5" /> },
    { id: 'colored', label: t.cursorCatColored, icon: <Disc className="w-3.5 h-3.5" /> },
  ];

  const activeCategory = cursor.cursorCategory || 'classic';
  const visiblePresets = CURSOR_STYLE_PRESETS.filter((p) => p.category === activeCategory);

  const clickModes: { id: ClickEffectMode; label: string; icon: React.ReactNode }[] = [
    { id: 'none', label: t.clickModeNone, icon: <Ban className="w-4 h-4" /> },
    { id: 'default', label: t.clickModeDefault, icon: <MousePointer className="w-4 h-4" /> },
    { id: 'ripple', label: t.clickModeRipple, icon: <Circle className="w-4 h-4" /> },
  ];

  const variants: { id: ClickEffectVariant; label: string; icon: React.ReactNode }[] = [
    { id: 'ring', label: t.effectRing, icon: <Circle className="w-4 h-4" /> },
    { id: 'diffusion', label: t.effectDiffusion, icon: <Disc className="w-4 h-4" /> },
    { id: 'spotlight', label: t.effectSpotlight, icon: <Sun className="w-4 h-4" /> },
    { id: 'sparkle', label: t.effectSparkle, icon: <Sparkles className="w-4 h-4" /> },
    { id: 'firework', label: t.effectFirework, icon: <Zap className="w-4 h-4" /> },
    { id: 'target', label: t.effectTarget, icon: <Crosshair className="w-4 h-4" /> },
  ];

  const opacityPercent = Math.round((cursor.spotlightOpacity ?? 0.75) * 100);

  return (
    <div className="space-y-4">
      {/* Live Interactive Cursor & Click Effect Test Area (Pre-Recording) */}
      {showInteractivePreview && (
        <div className="space-y-1.5">
          <div className="relative rounded-lg overflow-hidden border border-[#252B3B] bg-[#090B10]">
            <canvas
              ref={previewCanvasRef}
              onPointerMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                pointerPosRef.current = {
                  x: Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / Math.max(1, rect.width))),
                  y: Math.max(0.1, Math.min(0.9, (e.clientY - rect.top) / Math.max(1, rect.height))),
                };
                lastMovedAtRef.current = performance.now();
              }}
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                pointerPosRef.current = {
                  x: Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / Math.max(1, rect.width))),
                  y: Math.max(0.1, Math.min(0.9, (e.clientY - rect.top) / Math.max(1, rect.height))),
                };
                lastMovedAtRef.current = performance.now();
                lastClickAtRef.current = performance.now();
                if (cursor.clickSound) {
                  playClickSoundEffect();
                }
              }}
              className="w-full h-24 block cursor-none touch-none"
            />
            <span className="pointer-events-none absolute bottom-1.5 inset-x-0 text-center text-[11px] text-[#7E889F]">
              {t.cursorPreviewTestHint}
            </span>
          </div>
        </div>
      )}

      {/* Cursor Merge Mode + Arrow Size & Custom Style (Pre-Recording Only) */}
      {showInteractivePreview && (
        <>
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#CBD5E1]">{t.cursorModeLabel}</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#0B0D12] border border-[#222733]">
              <button
                type="button"
                onClick={() =>
                  onUpdateCursor({
                    cursorStyle:
                      lastCustomStyleRef.current === 'system'
                        ? 'arrow-black'
                        : lastCustomStyleRef.current,
                  })
                }
                className={`py-1.5 px-2 rounded-md text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                  !isMergeMode
                    ? 'bg-[#4F6EF7] text-white font-semibold'
                    : 'text-[#8E98B0] hover:text-[#F1F3F8]'
                }`}
              >
                {t.cursorModeCustom}
              </button>
              <button
                type="button"
                onClick={() => onUpdateCursor({ cursorStyle: 'system' })}
                className={`py-1.5 px-2 rounded-md text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                  isMergeMode
                    ? 'bg-[#4F6EF7] text-white font-semibold'
                    : 'text-[#8E98B0] hover:text-[#F1F3F8]'
                }`}
              >
                {t.cursorModeMergeOriginal}
              </button>
            </div>
            {isMergeMode ? (
              <p className="text-[11px] text-[#98A2B8] leading-relaxed bg-[#141822] border border-[#252B3B] rounded-lg px-3 py-2">
                {t.cursorMergeHint}
              </p>
            ) : (
              <p
                className={`text-[11px] leading-relaxed rounded-lg px-3 py-2 border ${
                  isDesktopApp
                    ? 'text-[#A7F3D0] bg-[#064E3B]/25 border-[#10B981]/35'
                    : 'text-[#FDE68A] bg-[#78350F]/30 border-[#F59E0B]/40'
                }`}
              >
                {isDesktopApp ? t.cursorAutoTransformDesktopHint : t.cursorAutoTransformWebHint}
              </p>
            )}
          </div>

          {!isMergeMode && (
            <>
              <div className="space-y-2 pt-3 border-t border-[#1D2230]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#CBD5E1]">{t.cursorSizeMultiplierLabel}</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onUpdateCursor({ cursorSize: 2.0 })}
                      className="text-[11px] text-[#4F6EF7] hover:text-[#7A93FA] transition-colors cursor-pointer"
                    >
                      {t.cursorSizeReset}
                    </button>
                    <span className="font-mono-tabular text-[#CBD5E1] font-semibold">
                      {cursor.cursorSize.toFixed(1)}x
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={4.0}
                  step={0.1}
                  dir="ltr"
                  value={cursor.cursorSize}
                  onChange={(e) => onUpdateCursor({ cursorSize: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div className="space-y-2.5 pt-3 border-t border-[#1D2230]">
                <span className="block text-xs font-medium text-[#CBD5E1]">{t.cursorStyleLabel}</span>

                {/* Category Tabs */}
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0B0D12] border border-[#222733]">
                  {categories.map((cat) => {
                    const active = activeCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => onUpdateCursor({ cursorCategory: cat.id })}
                        title={cat.label}
                        className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#1D2330] text-[#F1F3F8] font-medium'
                            : 'text-[#7E889F] hover:text-[#CBD5E1]'
                        }`}
                      >
                        {cat.icon}
                        <span className="truncate hidden sm:inline">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Visual Style Grid */}
                <div className="grid grid-cols-4 gap-2 p-2 rounded-lg bg-[#0B0D12] border border-[#1E2330]">
                  {visiblePresets.map((preset) => {
                    const selected = cursor.cursorStyle === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateCursor({
                            cursorStyle: preset.id,
                            cursorCategory: preset.category,
                          })
                        }
                        aria-label={preset.id}
                        className={`h-11 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#17213A] border-[#4F6EF7] ring-1 ring-[#4F6EF7]/60'
                            : 'bg-[#141822] border-[#242A3A] hover:border-[#3A435B]'
                        }`}
                      >
                        <CursorGlyphPreview preset={preset} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* Click Effect Mode */}
      <div className={`space-y-3 ${showInteractivePreview ? 'pt-3 border-t border-[#1D2230]' : ''}`}>
        <span className="block text-xs font-medium text-[#CBD5E1]">{t.clickEffectLabel}</span>

        <div className="grid grid-cols-3 gap-2">
          {clickModes.map((mode) => {
            const active = cursor.clickEffectMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  onUpdateCursor({
                    clickEffectMode: mode.id,
                    showClickRipple: mode.id !== 'none',
                  })
                }
                className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#17213A] border-[#4F6EF7] text-[#F1F3F8] font-medium'
                    : 'bg-[#0B0D12] border-[#222733] text-[#98A2B8] hover:text-[#E2E8F0] hover:border-[#333C52]'
                }`}
              >
                {mode.icon}
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>

        {/* Swatches + Opacity + Size + 6 Effect Variants */}
        {(cursor.clickEffectMode !== 'none' || cursor.showSpotlight) && (
          <div className="space-y-3.5 pt-1">
            {/* Color Swatches + Custom Color Picker */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                {CURSOR_COLOR_SWATCHES.map((hex) => {
                  const active = cursor.spotlightColor.toUpperCase() === hex.toUpperCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateCursor({ spotlightColor: hex })}
                      aria-label={hex}
                      style={{ backgroundColor: hex }}
                      className={`w-7 h-7 rounded-md border transition-transform cursor-pointer ${
                        active
                          ? 'border-white ring-2 ring-[#4F6EF7] scale-105'
                          : 'border-[#333B4E] hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>

              <label className="relative w-7 h-7 rounded-md overflow-hidden border border-[#333B4E] cursor-pointer shrink-0">
                <span
                  className="block w-full h-full"
                  style={{
                    background:
                      'conic-gradient(#F43F5E, #FB923C, #FACC15, #4ADE80, #38BDF8, #A855F7, #F43F5E)',
                  }}
                />
                <input
                  type="color"
                  value={cursor.spotlightColor}
                  onChange={(e) => onUpdateCursor({ spotlightColor: e.target.value })}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </label>
            </div>

            {/* Opacity & Effect Size */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#CBD5E1]">{t.cursorOpacityLabel}</span>
                  <span className="font-mono-tabular text-[#98A2B8]">{opacityPercent}</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  dir="ltr"
                  value={opacityPercent}
                  onChange={(e) =>
                    onUpdateCursor({ spotlightOpacity: parseInt(e.target.value, 10) / 100 })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#CBD5E1]">{t.cursorSizeLabel}</span>
                  <span className="font-mono-tabular text-[#98A2B8]">{cursor.spotlightSize}</span>
                </div>
                <input
                  type="range"
                  min={14}
                  max={72}
                  step={2}
                  dir="ltr"
                  value={cursor.spotlightSize}
                  onChange={(e) =>
                    onUpdateCursor({ spotlightSize: parseInt(e.target.value, 10) })
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>

            {/* 6 Effect Variant Cards */}
            {cursor.clickEffectMode === 'ripple' && (
              <div className="grid grid-cols-3 gap-2">
                {variants.map((v) => {
                  const active = cursor.clickEffectVariant === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        onUpdateCursor({
                          clickEffectVariant: v.id,
                          showSpotlight: v.id === 'spotlight' ? true : cursor.showSpotlight,
                        });
                        lastClickAtRef.current = performance.now();
                      }}
                      className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#17213A] border-[#4F6EF7] text-[#F1F3F8] font-medium'
                          : 'bg-[#0B0D12] border-[#222733] text-[#98A2B8] hover:text-[#E2E8F0] hover:border-[#333C52]'
                      }`}
                    >
                      {v.icon}
                      <span className="truncate max-w-full">{v.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sound, Persistent Spotlight & Idle Auto-Hide Toggles */}
      <div className="space-y-2.5 pt-3 border-t border-[#1D2230]">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs font-medium text-[#CBD5E1]">{t.cursorSpotlightLabel}</span>
          <input
            type="checkbox"
            checked={cursor.showSpotlight}
            onChange={(e) => onUpdateCursor({ showSpotlight: e.target.checked })}
            className="h-4 w-4 rounded border-[#363E52] bg-[#0B0D12] text-[#4F6EF7]"
          />
        </label>

        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs font-medium text-[#CBD5E1]">{t.cursorClickSoundLabel}</span>
          <input
            type="checkbox"
            checked={cursor.clickSound}
            onChange={(e) => {
              const next = e.target.checked;
              onUpdateCursor({ clickSound: next });
              if (next) playClickSoundEffect();
            }}
            className="h-4 w-4 rounded border-[#363E52] bg-[#0B0D12] text-[#4F6EF7]"
          />
        </label>

        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs font-medium text-[#CBD5E1]">{t.hideCursorIdleLabel}</span>
          <input
            type="checkbox"
            checked={cursor.hideWhenIdle}
            onChange={(e) => onUpdateCursor({ hideWhenIdle: e.target.checked })}
            className="h-4 w-4 rounded border-[#363E52] bg-[#0B0D12] text-[#4F6EF7]"
          />
        </label>
      </div>
    </div>
  );
};
