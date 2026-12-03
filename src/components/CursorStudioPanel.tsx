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
      <div className="flex flex-col items-center gap-0.5 text-[#333740] dark:text-[#CBD5E1]">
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
          d="M11.45 5.65 C11.45 4.55 12.05 4.2 12.8 4.2 C13.55 4.2 14.15 4.55 14.15 5.65 L14.15 11.35 C14.15 10.15 14.85 9.65 15.45 9.65 C16.10 9.65 16.65 10.15 16.65 11.45 L16.65 12.0 C16.65 10.8 17.3 10.35 17.9 10.35 C18.55 10.35 19.1 10.85 19.1 12.1 L19.1 12.75 C19.1 11.65 19.7 11.25 20.3 11.25 C20.95 11.25 21.45 11.75 21.45 12.95 L21.45 16.8 C21.45 18.9 20.25 20.6 19.35 21.7 L19.35 22.8 C19.35 23.35 18.95 23.65 18.35 23.65 L11.85 23.65 C11.25 23.65 10.9 23.3 10.9 22.75 L10.9 21.3 C10.35 20.05 8.75 17.95 7.25 15.65 C6.6 14.65 6.65 13.4 7.45 12.75 C8.25 12.1 9.45 12.4 10.5 13.65 L11.45 14.85 Z"
          fill={preset.fill}
          stroke={preset.stroke}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M14.15 11.35 V14.5 M16.65 12.0 V14.7 M19.1 12.75 V15.0"
          stroke={preset.stroke}
          strokeWidth="1.05"
          strokeLinecap="round"
          opacity="0.72"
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

          // Subtle technical dot grid adapted to current theme
          const isDarkTheme = document.documentElement.classList.contains('dark');
          ctx.fillStyle = isDarkTheme ? '#080A10' : '#EAE6DD';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = isDarkTheme
            ? 'rgba(148, 163, 184, 0.16)'
            : 'rgba(71, 85, 105, 0.22)';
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

          const clickSpeed = Math.max(0.4, Math.min(2.5, cfg.clickEffectSpeed ?? 1.0));
          const clickDur = 0.6 / clickSpeed;
          const elapsedClick = (now - lastClickAtRef.current) / 1000;
          const rippleProgress =
            elapsedClick >= 0 && elapsedClick <= clickDur ? elapsedClick / clickDur : null;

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
    <div className={showInteractivePreview ? 'space-y-2.5' : 'space-y-4'}>
      {/* Pre-Recording Top Row: Cursor Mode & Fixed-Height Notice alongside Preview Canvas */}
      {showInteractivePreview && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-x-3 gap-y-1">
          {/* Cursor Behavior Mode + Fixed-Height Status Banner */}
          <div className="md:col-span-7 flex flex-col gap-1.5">
            <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1] leading-4">
              {t.cursorModeLabel}
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E]">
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
                className={`py-1.5 px-2 rounded-md text-[11px] leading-4 transition-colors cursor-pointer whitespace-nowrap ${
                  !isMergeMode
                    ? 'bg-[#4F6EF7] text-white font-semibold'
                    : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#8E98B0] dark:hover:text-[#F1F3F8]'
                }`}
              >
                {t.cursorModeCustom}
              </button>
              <button
                type="button"
                onClick={() => onUpdateCursor({ cursorStyle: 'system' })}
                className={`py-1.5 px-2 rounded-md text-[11px] leading-4 transition-colors cursor-pointer whitespace-nowrap ${
                  isMergeMode
                    ? 'bg-[#4F6EF7] text-white font-semibold'
                    : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#8E98B0] dark:hover:text-[#F1F3F8]'
                }`}
              >
                {t.cursorModeMergeOriginal}
              </button>
            </div>
            <div
              className={`min-h-[54px] md:h-[64px] flex items-center rounded-lg px-2.5 py-1 border text-[10px] xl:text-[10.5px] leading-[1.28] ${
                isMergeMode
                  ? 'text-[#4A4F5A] bg-[#EFECE6] border-[#DDD8CE] dark:text-[#98A2B8] dark:bg-[#192032] dark:border-[#313D5B]'
                  : isDesktopApp
                  ? 'text-[#065F46] bg-[#D1FAE5] border-[#6EE7B7] dark:text-[#A7F3D0] dark:bg-[#064E3B]/25 dark:border-[#10B981]/35'
                  : 'text-[#92400E] bg-[#FEF3C7] border-[#FCD34D] dark:text-[#FDE68A] dark:bg-[#78350F]/30 dark:border-[#F59E0B]/40'
              }`}
            >
              <p className="w-full">
                {isMergeMode
                  ? t.cursorMergeHint
                  : isDesktopApp
                  ? t.cursorAutoTransformDesktopHint
                  : t.cursorAutoTransformWebHint}
              </p>
            </div>
          </div>

          {/* Live Interactive Cursor & Click Effect Test Area (aligns bottom-to-bottom with notice box) */}
          <div className="md:col-span-5 flex flex-col">
            <div className="flex-1 min-h-[116px] relative rounded-lg overflow-hidden border border-[#D3CDC1] bg-[#EAE6DD] dark:border-[#2D3852] dark:bg-[#080A10]">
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
                className={`absolute inset-0 w-full h-full block touch-none ${
                  isMergeMode ? 'cursor-default' : 'cursor-none'
                }`}
              />
            </div>
          </div>

          {/* Hint strictly below the preview canvas */}
          <div className="md:col-start-8 md:col-span-5 text-center leading-none pt-0.5">
            <span className="text-[11px] font-medium text-[#5F6570] dark:text-[#7E889F]">
              {t.cursorPreviewTestHint}
            </span>
          </div>
        </div>
      )}

      {/* Arrow Size & Custom Style (Pre-Recording Only) */}
      {showInteractivePreview && !isMergeMode && (
        <>
          <div className="space-y-1 pt-2 border-t border-[#E5E0D6] dark:border-[#27314A]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.cursorSizeMultiplierLabel}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onUpdateCursor({ cursorSize: 2.0 })}
                  className="text-[11px] text-[#3B5BDB] hover:text-[#2F4BC4] dark:text-[#4F6EF7] dark:hover:text-[#7A93FA] transition-colors cursor-pointer"
                >
                  {t.cursorSizeReset}
                </button>
                <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1] font-semibold">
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

          <div className="space-y-1.5 pt-2 border-t border-[#E5E0D6] dark:border-[#27314A]">
            <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.cursorStyleLabel}</span>

            {/* Category Tabs */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E]">
              {categories.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onUpdateCursor({ cursorCategory: cat.id })}
                    title={cat.label}
                    className={`flex items-center justify-center gap-1 py-1 px-1.5 rounded-md text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#1D263B] dark:text-[#F1F3F8] font-medium'
                        : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#CBD5E1]'
                    }`}
                  >
                    {cat.icon}
                    <span className="truncate hidden sm:inline">{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Visual Style Grid */}
            <div className="grid grid-cols-4 gap-1.5 p-1.5 rounded-lg bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E]">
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
                    className={`h-9 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] ring-1 ring-[#4F6EF7]/60 dark:bg-[#1D2B4D]'
                        : 'bg-[#F7F5F0] border-[#D3CDC1] hover:border-[#9CA3AF] dark:bg-[#182032] dark:border-[#2F3B57] dark:hover:border-[#495A82]'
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

      {/* Click Effect Mode */}
      <div className={showInteractivePreview ? 'space-y-2 pt-2 border-t border-[#E5E0D6] dark:border-[#27314A]' : 'space-y-3'}>
        <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.clickEffectLabel}</span>

        <div className="grid grid-cols-3 gap-2">
          {clickModes.map((mode) => {
            const active = cursor.clickEffectMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  onUpdateCursor({
                    clickEffectMode: mode.id,
                    showClickRipple: mode.id !== 'none',
                  });
                  if (mode.id !== 'none') {
                    lastClickAtRef.current = performance.now();
                  }
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  showInteractivePreview ? 'py-1.5 px-2' : 'flex-col py-2.5 px-2'
                } ${
                  active
                    ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#1A1C20] dark:bg-[#1D2B4D] dark:text-[#F1F3F8] font-medium'
                    : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#4A4F5A] hover:text-[#1A1C20] hover:border-[#9CA3AF] dark:bg-[#0D101A] dark:border-[#2B354E] dark:text-[#98A2B8] dark:hover:text-[#E2E8F0] dark:hover:border-[#3E4C6F]'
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
          <div className={showInteractivePreview ? 'space-y-2 pt-1' : 'space-y-3.5 pt-1'}>
            {/* Color Swatches + Custom Color Picker */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {CURSOR_COLOR_SWATCHES.map((hex) => {
                  const active = cursor.spotlightColor.toUpperCase() === hex.toUpperCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateCursor({ spotlightColor: hex })}
                      aria-label={hex}
                      style={{ backgroundColor: hex }}
                      className={`${showInteractivePreview ? 'w-6 h-6' : 'w-7 h-7'} rounded-md border transition-transform cursor-pointer ${
                        active
                          ? 'border-[#1A1C20] dark:border-white ring-2 ring-[#4F6EF7] scale-105'
                          : 'border-[#C9C3B8] dark:border-[#333B4E] hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>

              <label className={`relative ${showInteractivePreview ? 'w-6 h-6' : 'w-7 h-7'} rounded-md overflow-hidden border border-[#C9C3B8] dark:border-[#333B4E] cursor-pointer shrink-0`}>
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

            {/* Opacity, Effect Size & Speed */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#333740] dark:text-[#CBD5E1]">{t.cursorOpacityLabel}</span>
                  <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">{opacityPercent}</span>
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

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#333740] dark:text-[#CBD5E1]">{t.cursorSizeLabel}</span>
                  <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">{cursor.spotlightSize}</span>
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

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#333740] dark:text-[#CBD5E1]">{t.cursorSpeedLabel}</span>
                  <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                    {(cursor.clickEffectSpeed ?? 1.0).toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.5}
                  step={0.1}
                  dir="ltr"
                  value={cursor.clickEffectSpeed ?? 1.0}
                  onChange={(e) =>
                    onUpdateCursor({ clickEffectSpeed: parseFloat(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>

            {/* 6 Effect Variant Cards */}
            {cursor.clickEffectMode === 'ripple' && (
              <div className={`grid gap-1.5 ${showInteractivePreview ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-3 gap-2'}`}>
                {variants.map((v) => {
                  const active = cursor.clickEffectVariant === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        onUpdateCursor({
                          clickEffectVariant: v.id,
                        });
                        lastClickAtRef.current = performance.now();
                      }}
                      className={`flex flex-col items-center justify-center gap-1 rounded-lg border text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                        showInteractivePreview ? 'py-1.5 px-1.5' : 'py-2.5 px-2 gap-1.5'
                      } ${
                        active
                          ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#1A1C20] dark:bg-[#1D2B4D] dark:text-[#F1F3F8] font-medium'
                          : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#4A4F5A] hover:text-[#1A1C20] hover:border-[#9CA3AF] dark:bg-[#0D101A] dark:border-[#2B354E] dark:text-[#98A2B8] dark:hover:text-[#E2E8F0] dark:hover:border-[#3E4C6F]'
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
      {showInteractivePreview ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#E5E0D6] dark:border-[#27314A]">
          <label className="flex items-center justify-start gap-2 px-2.5 py-1.5 rounded-lg border border-[#DDD8CE] bg-[#EFECE6]/70 hover:bg-[#EAE6DD] dark:border-[#2B354E] dark:bg-[#0D101A] dark:hover:bg-[#192032] transition-colors cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cursor.showSpotlight}
              onChange={(e) => onUpdateCursor({ showSpotlight: e.target.checked })}
              className="h-4 w-4 shrink-0 rounded border-[#C9C3B8] bg-[#F7F5F0] dark:border-[#3B4766] dark:bg-[#161D2E] text-[#4F6EF7]"
            />
            <span className="text-[11px] font-medium text-[#333740] dark:text-[#CBD5E1] leading-tight">
              {t.cursorSpotlightLabel}
            </span>
          </label>

          <label className="flex items-center justify-start gap-2 px-2.5 py-1.5 rounded-lg border border-[#DDD8CE] bg-[#EFECE6]/70 hover:bg-[#EAE6DD] dark:border-[#2B354E] dark:bg-[#0D101A] dark:hover:bg-[#192032] transition-colors cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cursor.clickSound}
              onChange={(e) => {
                const next = e.target.checked;
                onUpdateCursor({ clickSound: next });
                if (next) playClickSoundEffect();
              }}
              className="h-4 w-4 shrink-0 rounded border-[#C9C3B8] bg-[#F7F5F0] dark:border-[#3B4766] dark:bg-[#161D2E] text-[#4F6EF7]"
            />
            <span className="text-[11px] font-medium text-[#333740] dark:text-[#CBD5E1] leading-tight">
              {t.cursorClickSoundLabel}
            </span>
          </label>

          <label className="flex items-center justify-start gap-2 px-2.5 py-1.5 rounded-lg border border-[#DDD8CE] bg-[#EFECE6]/70 hover:bg-[#EAE6DD] dark:border-[#2B354E] dark:bg-[#0D101A] dark:hover:bg-[#192032] transition-colors cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cursor.hideWhenIdle}
              onChange={(e) => onUpdateCursor({ hideWhenIdle: e.target.checked })}
              className="h-4 w-4 shrink-0 rounded border-[#C9C3B8] bg-[#F7F5F0] dark:border-[#3B4766] dark:bg-[#161D2E] text-[#4F6EF7]"
            />
            <span className="text-[11px] font-medium text-[#333740] dark:text-[#CBD5E1] leading-tight">
              {t.hideCursorIdleLabel}
            </span>
          </label>
        </div>
      ) : (
        <div className="space-y-2.5 pt-3 border-t border-[#E5E0D6] dark:border-[#27314A]">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.cursorSpotlightLabel}</span>
            <input
              type="checkbox"
              checked={cursor.showSpotlight}
              onChange={(e) => onUpdateCursor({ showSpotlight: e.target.checked })}
              className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#3B4766] dark:bg-[#0D101A] text-[#4F6EF7]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.cursorClickSoundLabel}</span>
            <input
              type="checkbox"
              checked={cursor.clickSound}
              onChange={(e) => {
                const next = e.target.checked;
                onUpdateCursor({ clickSound: next });
                if (next) playClickSoundEffect();
              }}
              className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#3B4766] dark:bg-[#0D101A] text-[#4F6EF7]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.hideCursorIdleLabel}</span>
            <input
              type="checkbox"
              checked={cursor.hideWhenIdle}
              onChange={(e) => onUpdateCursor({ hideWhenIdle: e.target.checked })}
              className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#3B4766] dark:bg-[#0D101A] text-[#4F6EF7]"
            />
          </label>
        </div>
      )}
    </div>
  );
};
