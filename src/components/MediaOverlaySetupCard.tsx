import React, { useEffect, useRef } from 'react';
import {
  Camera,
  CameraOff,
  Circle,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Image as ImageIcon,
  Move,
  RectangleHorizontal,
  Square,
  Trash2,
  Video,
} from 'lucide-react';
import { CameraDeviceInfo, WebcamStatus } from '../hooks/useMediaOverlays';
import { Translations } from '../i18n/translations';
import {
  MediaOverlayLayer,
  OverlayShapeType,
} from '../types/studio';

interface MediaOverlaySetupCardProps {
  t: Translations;
  layers: MediaOverlayLayer[];
  selectedLayerId: string | null;
  webcamStream: MediaStream | null;
  webcamStatus: WebcamStatus;
  webcamError: string | null;
  cameraDevices: CameraDeviceInfo[];
  activeDeviceId: string;
  onSelectLayer: (id: string | null) => void;
  onAddWebcam: () => void;
  onStopWebcam: () => void;
  onSwitchCamera: (deviceId: string) => void;
  onUploadImage: (file: File) => void;
  onUploadVideo: (file: File) => void;
  onUpdateLayer: (id: string, patch: Partial<MediaOverlayLayer>) => void;
  onDeleteLayer: (id: string) => void;
  compact?: boolean;
}

const StageVideoElement: React.FC<{
  stream?: MediaStream | null;
  src?: string | null;
  mirror: boolean;
  muted?: boolean;
  loop?: boolean;
}> = ({ stream, src, mirror, muted = true, loop = true }) => {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (stream) {
      el.srcObject = stream;
      el.play().catch(() => {});
    } else if (src) {
      el.srcObject = null;
      el.src = src;
      el.play().catch(() => {});
    }
  }, [stream, src]);

  return (
    <video
      ref={ref}
      muted={muted}
      loop={loop}
      playsInline
      autoPlay
      className="w-full h-full object-cover pointer-events-none select-none"
      style={{ transform: mirror ? 'scaleX(-1)' : undefined }}
    />
  );
};

export const MediaOverlaySetupCard: React.FC<MediaOverlaySetupCardProps> = ({
  t,
  layers,
  selectedLayerId,
  webcamStream,
  webcamStatus,
  webcamError,
  cameraDevices,
  activeDeviceId,
  onSelectLayer,
  onAddWebcam,
  onStopWebcam,
  onSwitchCamera,
  onUploadImage,
  onUploadVideo,
  onUpdateLayer,
  onDeleteLayer,
  compact = false,
}) => {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    layerId: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
    initSize: number;
    stageW: number;
    stageH: number;
  } | null>(null);

  const selectedLayer =
    layers.find((l) => l.id === selectedLayerId) || layers[0] || null;
  const hasWebcamLayer = layers.some((l) => l.kind === 'webcam');

  const handleLayerPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    layer: MediaOverlayLayer,
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    onSelectLayer(layer.id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      layerId: layer.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initX: layer.x,
      initY: layer.y,
      initSize: layer.size,
      stageW: Math.max(1, rect.width),
      stageH: Math.max(1, rect.height),
    };
  };

  const handleLayerPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (drag.mode === 'move') {
      const nextX = Math.max(0.04, Math.min(0.96, drag.initX + dx / drag.stageW));
      const nextY = Math.max(0.04, Math.min(0.96, drag.initY + dy / drag.stageH));
      onUpdateLayer(drag.layerId, {
        x: Number(nextX.toFixed(3)),
        y: Number(nextY.toFixed(3)),
      });
    } else {
      const minSide = Math.min(drag.stageW, drag.stageH);
      const delta = (dx + dy) / Math.max(1, minSide);
      const nextSize = Math.max(0.08, Math.min(0.8, drag.initSize + delta));
      onUpdateLayer(drag.layerId, { size: Number(nextSize.toFixed(3)) });
    }
  };

  const handleLayerPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  return (
    <div className={`flex flex-col ${compact ? 'gap-2.5' : 'gap-4'}`}>
      {/* Add Buttons Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (hasWebcamLayer && webcamStatus === 'active') {
              onStopWebcam();
            } else {
              onAddWebcam();
            }
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
            hasWebcamLayer && webcamStatus === 'active'
              ? 'bg-[#DC2626]/12 border-[#DC2626]/35 text-[#B91C1C] hover:bg-[#DC2626]/20 dark:bg-[#DC2626]/15 dark:border-[#DC2626]/40 dark:text-[#FCA5A5] dark:hover:bg-[#DC2626]/25'
              : 'bg-[#4F6EF7] border-[#4F6EF7] text-white hover:bg-[#3F5EE6]'
          }`}
        >
          {hasWebcamLayer && webcamStatus === 'active' ? (
            <>
              <CameraOff className="w-3.5 h-3.5" />
              <span>{t.mediaOverlayStopCam}</span>
            </>
          ) : (
            <>
              <Camera className="w-3.5 h-3.5" />
              <span>
                {hasWebcamLayer ? t.mediaOverlayStartCam : t.mediaOverlayAddWebcam}
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:text-[#E2E8F0] dark:border-[#344263] transition-colors cursor-pointer"
        >
          <ImageIcon className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8]" />
          <span>{t.mediaOverlayAddImage}</span>
        </button>

        <button
          type="button"
          onClick={() => videoInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:text-[#E2E8F0] dark:border-[#344263] transition-colors cursor-pointer"
        >
          <Video className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" />
          <span>{t.mediaOverlayAddVideo}</span>
        </button>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadImage(file);
            e.target.value = '';
          }}
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadVideo(file);
            e.target.value = '';
          }}
        />
      </div>

      {webcamStatus === 'error' && webcamError && (
        <div className="p-2.5 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
          {t.mediaOverlayPermissionError}
        </div>
      )}

      {/* Interactive Live Canvas Mockup */}
      <div
        ref={stageRef}
        dir="ltr"
        onClick={() => onSelectLayer(null)}
        className={`relative aspect-video w-full ${
          compact ? 'max-h-[250px] max-w-[445px] mx-auto' : ''
        } rounded-xl overflow-hidden border border-[#D3CDC1] dark:border-[#2E3A56] bg-gradient-to-br from-[#172036] via-[#111521] to-[#1A1432] select-none`}
      >
        {/* Mock screen card inside background */}
        <div className="absolute inset-4 rounded-lg bg-[#0B0D12]/90 border border-white/10 shadow-2xl flex flex-col overflow-hidden pointer-events-none">
          <div className="h-4 bg-[#161922] border-b border-white/5 flex items-center gap-1 px-2">
            <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
            <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
            <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
          </div>
          <div className="flex-1 grid grid-cols-12 gap-2 p-3 opacity-35">
            <div className="col-span-3 rounded bg-white/5" />
            <div className="col-span-9 rounded bg-white/5 flex flex-col gap-2 p-2">
              <div className="h-3 w-1/3 rounded bg-white/10" />
              <div className="flex-1 rounded bg-white/5" />
            </div>
          </div>
        </div>

        {/* Rendered Overlay Layers */}
        {layers.map((layer) => {
          if (!layer.visible) return null;
          const isSelected = selectedLayer?.id === layer.id;
          // Compute percentages matching canvasRenderer (relative to 16:9 box height=9/16)
          const minDimPctW = layer.size * (9 / 16) * 100;
          const minDimPctH = layer.size * 100;
          const heightPct =
            layer.shape === 'rectangle'
              ? minDimPctH * (layer.rectAspect ?? 0.625)
              : minDimPctH;
          const radiusCss =
            layer.shape === 'circle'
              ? '9999px'
              : `${Math.round((layer.borderRadius ?? 20) * 0.45)}px`;

          return (
            <div
              key={layer.id}
              style={{
                left: `${layer.x * 100}%`,
                top: `${layer.y * 100}%`,
                width: `${minDimPctW}%`,
                height: `${heightPct}%`,
                transform: 'translate(-50%, -50%)',
                borderRadius: radiusCss,
                opacity: layer.opacity ?? 1,
                boxShadow:
                  layer.shadowIntensity > 0
                    ? `0 8px 24px rgba(0,0,0,${(0.55 * layer.shadowIntensity).toFixed(2)})`
                    : undefined,
                border:
                  layer.borderWidth > 0
                    ? `${Math.max(1, Math.round(layer.borderWidth * 0.5))}px solid ${layer.borderColor}`
                    : undefined,
              }}
              onPointerDown={(e) => handleLayerPointerDown(e, layer, 'move')}
              onPointerMove={handleLayerPointerMove}
              onPointerUp={handleLayerPointerUp}
              onPointerCancel={handleLayerPointerUp}
              className={`absolute cursor-move touch-none group ${
                isSelected ? 'ring-2 ring-[#4F6EF7] ring-offset-1 ring-offset-transparent z-20' : 'z-10'
              }`}
            >
              <div
                className="w-full h-full overflow-hidden bg-[#0E1118]"
                style={{ borderRadius: radiusCss }}
              >
                {layer.kind === 'webcam' ? (
                  layer.url ? (
                    <StageVideoElement
                      src={layer.url}
                      mirror={layer.mirror}
                      muted={layer.muted !== false}
                      loop={layer.loop !== false}
                    />
                  ) : webcamStream && webcamStatus === 'active' ? (
                    <StageVideoElement stream={webcamStream} mirror={layer.mirror} />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#141824] text-[#7E889F] p-2">
                      <Camera className="w-5 h-5 mb-1 text-[#4F6EF7]" />
                      <span className="text-[9px] text-center leading-tight">
                        {webcamStatus === 'starting' ? '...' : t.mediaOverlayWebcamTag}
                      </span>
                    </div>
                  )
                ) : layer.kind === 'image' && layer.url ? (
                  <img
                    src={layer.url}
                    alt={layer.name}
                    className="w-full h-full object-cover pointer-events-none select-none"
                    style={{ transform: layer.mirror ? 'scaleX(-1)' : undefined }}
                  />
                ) : layer.kind === 'video' && layer.url ? (
                  <StageVideoElement
                    src={layer.url}
                    mirror={layer.mirror}
                    muted={layer.muted !== false}
                    loop={layer.loop !== false}
                  />
                ) : null}
              </div>

              {isSelected && (
                <div
                  onPointerDown={(e) => handleLayerPointerDown(e, layer, 'resize')}
                  onPointerMove={handleLayerPointerMove}
                  onPointerUp={handleLayerPointerUp}
                  onPointerCancel={handleLayerPointerUp}
                  className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-[#4F6EF7] shadow-md cursor-nwse-resize z-30"
                />
              )}
            </div>
          );
        })}

        {layers.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center pointer-events-none">
            <div className="bg-[#0D1017]/90 border border-[#252B3B] rounded-xl px-4 py-3 max-w-xs space-y-1">
              <p className="text-xs font-semibold text-[#F1F3F8]">{t.mediaOverlayEmptyTitle}</p>
              <p className="text-[11px] text-[#7E889F] leading-relaxed">{t.mediaOverlayEmptyBody}</p>
            </div>
          </div>
        ) : (
          <div className="absolute bottom-2 left-2.5 px-2 py-0.5 rounded bg-black/60 text-[10px] text-[#CBD5E1] inline-flex items-center gap-1 pointer-events-none">
            <Move className="w-3 h-3 text-[#4F6EF7]" />
            <span>{t.mediaOverlayDragHint}</span>
          </div>
        )}
      </div>

      {/* Layers List */}
      {layers.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {layers.map((layer) => {
            const active = selectedLayer?.id === layer.id;
            return (
              <div
                key={layer.id}
                onClick={() => onSelectLayer(layer.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#1A1C20] dark:text-[#F1F3F8]'
                    : 'bg-[#EAE6DD] border-[#D8D3C8] text-[#4A4F5A] hover:text-[#1A1C20] dark:bg-[#0D101A] dark:border-[#2B354E] dark:text-[#98A2B8] dark:hover:text-[#E2E8F0]'
                }`}
              >
                <span className="truncate max-w-[110px] font-medium">{layer.name}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateLayer(layer.id, { visible: !layer.visible });
                  }}
                  className="p-0.5 text-[#5F6570] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-white cursor-pointer"
                >
                  {layer.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteLayer(layer.id);
                  }}
                  className="p-0.5 text-[#B91C1C] hover:text-[#991B1B] dark:text-[#FCA5A5] dark:hover:text-[#F87171] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Selected Layer Quick Controls */}
      {selectedLayer && (
        <div className="bg-[#EFECE6] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg p-3.5 space-y-3">
          {selectedLayer.kind === 'webcam' && cameraDevices.length > 0 && (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5F6570] dark:text-[#98A2B8]">
                {t.mediaOverlayCameraLabel}
              </span>
              <select
                value={activeDeviceId || selectedLayer.deviceId || ''}
                onChange={(e) => onSwitchCamera(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#F7F5F0] border border-[#D3CDC1] text-[#1A1C20] dark:bg-[#161D2E] dark:border-[#303B56] rounded-lg dark:text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7] cursor-pointer"
              >
                {cameraDevices.map((dev) => (
                  <option key={dev.deviceId} value={dev.deviceId}>
                    {dev.label || t.mediaOverlayDefaultCamera}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Shape + Quick Snap */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-[#5F6570] dark:text-[#98A2B8]">
                {t.effectShapeLabel}
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#E5E1D8] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56] rounded-lg">
                {(
                  [
                    { id: 'circle', label: t.shapeCircle, icon: <Circle className="w-3 h-3" /> },
                    { id: 'square', label: t.shapeSquare, icon: <Square className="w-3 h-3" /> },
                    {
                      id: 'rectangle',
                      label: t.shapeRectangle,
                      icon: <RectangleHorizontal className="w-3 h-3" />,
                    },
                  ] as { id: OverlayShapeType; label: string; icon: React.ReactNode }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateLayer(selectedLayer.id, { shape: opt.id })}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] rounded-md transition-colors cursor-pointer ${
                      selectedLayer.shape === opt.id
                        ? 'bg-[#4F6EF7] text-white font-semibold'
                        : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#8E98B0] dark:hover:text-white'
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-[#5F6570] dark:text-[#98A2B8]">
                {t.mediaOverlayPositionLabel}
              </span>
              <div className="grid grid-cols-5 gap-1 p-1 bg-[#E5E1D8] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56] rounded-lg">
                {[
                  { label: '↙', x: 0.14, y: 0.82, title: t.mediaOverlaySnapBL },
                  { label: '↘', x: 0.86, y: 0.82, title: t.mediaOverlaySnapBR },
                  { label: '↖', x: 0.14, y: 0.18, title: t.mediaOverlaySnapTL },
                  { label: '↗', x: 0.86, y: 0.18, title: t.mediaOverlaySnapTR },
                  { label: '•', x: 0.5, y: 0.5, title: t.mediaOverlaySnapCenter },
                ].map((pos) => (
                  <button
                    key={pos.title}
                    type="button"
                    title={pos.title}
                    onClick={() => onUpdateLayer(selectedLayer.id, { x: pos.x, y: pos.y })}
                    className="py-1.5 text-xs rounded-md text-[#333740] hover:bg-[#F7F5F0] hover:text-[#1A1C20] dark:text-[#CBD5E1] dark:hover:bg-[#232D45] dark:hover:text-white transition-colors cursor-pointer"
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sliders: Size + Radius */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#5F6570] dark:text-[#98A2B8]">
                  {t.mediaOverlaySizeLabel}
                </span>
                <span className="font-mono-tabular text-[#1A1C20] dark:text-[#CBD5E1]">
                  {Math.round(selectedLayer.size * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.08}
                max={0.75}
                step={0.01}
                dir="ltr"
                value={selectedLayer.size}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, { size: parseFloat(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>

            {selectedLayer.shape !== 'circle' ? (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#5F6570] dark:text-[#98A2B8]">
                    {t.mediaOverlayRadiusLabel}
                  </span>
                  <span className="font-mono-tabular text-[#1A1C20] dark:text-[#CBD5E1]">
                    {selectedLayer.borderRadius}px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={64}
                  step={2}
                  dir="ltr"
                  value={selectedLayer.borderRadius}
                  onChange={(e) =>
                    onUpdateLayer(selectedLayer.id, {
                      borderRadius: parseInt(e.target.value, 10),
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>
            ) : (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayer(selectedLayer.id, { mirror: !selectedLayer.mirror })
                  }
                  className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                    selectedLayer.mirror
                      ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#1A1C20] dark:bg-[#4F6EF7]/20 dark:text-[#F1F3F8]'
                      : 'bg-[#F7F5F0] border-[#D3CDC1] text-[#4A4F5A] hover:text-[#1A1C20] dark:bg-[#161D2E] dark:border-[#303B56] dark:text-[#98A2B8] dark:hover:text-white'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                  <span>{t.mediaOverlayMirrorLabel}</span>
                </button>
              </div>
            )}
          </div>

          {selectedLayer.shape !== 'circle' && (
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateLayer(selectedLayer.id, { mirror: !selectedLayer.mirror })
                }
                className={`inline-flex items-center gap-1.5 py-1 px-2.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                  selectedLayer.mirror
                    ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#1A1C20] dark:bg-[#4F6EF7]/20 dark:text-[#F1F3F8]'
                    : 'bg-[#F7F5F0] border-[#D3CDC1] text-[#4A4F5A] hover:text-[#1A1C20] dark:bg-[#161D2E] dark:border-[#303B56] dark:text-[#98A2B8] dark:hover:text-white'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>{t.mediaOverlayMirrorLabel}</span>
              </button>
              <span className="text-[11px] text-[#646973] dark:text-[#7E889F]">
                {t.mediaOverlaySetupHint}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
