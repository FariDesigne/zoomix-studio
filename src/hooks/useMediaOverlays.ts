import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MediaOverlayLayer } from '../types/studio';

export type WebcamStatus = 'idle' | 'starting' | 'active' | 'error';

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

export function isMediaOverlayActiveAtTime(layer: MediaOverlayLayer, currentTime: number): boolean {
  if (!layer.visible) return false;
  if (layer.alwaysVisible !== false) return true;
  const start = layer.startTime ?? 0;
  const end = layer.endTime ?? Number.POSITIVE_INFINITY;
  return currentTime >= start && currentTime <= end;
}

export function useMediaOverlays(layers: MediaOverlayLayer[]) {
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [webcamStatus, setWebcamStatus] = useState<WebcamStatus>('idle');
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [cameraDevices, setCameraDevices] = useState<CameraDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string>('');
  const [mediaVersion, setMediaVersion] = useState(0);

  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const imageCacheRef = useRef<Map<string, { url: string; el: HTMLImageElement; ready: boolean }>>(
    new Map()
  );
  const videoCacheRef = useRef<Map<string, { url: string; el: HTMLVideoElement; ready: boolean }>>(
    new Map()
  );

  const refreshCameraDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      setCameraDevices(videoInputs);
      return videoInputs;
    } catch {
      return [];
    }
  }, []);

  const stopWebcam = useCallback(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      webcamStreamRef.current = null;
    }
    if (webcamVideoRef.current) {
      webcamVideoRef.current.pause();
      webcamVideoRef.current.srcObject = null;
    }
    setWebcamStream(null);
    setWebcamStatus('idle');
    setWebcamError(null);
    setMediaVersion((v) => v + 1);
  }, []);

  const startWebcam = useCallback(
    async (requestedDeviceId?: string): Promise<boolean> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setWebcamStatus('error');
        setWebcamError('Camera API unavailable');
        return false;
      }

      setWebcamStatus('starting');
      setWebcamError(null);

      // Stop any previous stream first so hardware doesn't conflict
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach((t) => t.stop());
        webcamStreamRef.current = null;
      }

      const targetDeviceId = requestedDeviceId ?? activeDeviceId;
      const videoConstraint: MediaTrackConstraints | boolean = targetDeviceId
        ? {
            deviceId: { exact: targetDeviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          }
        : {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
            facingMode: 'user',
          };

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraint,
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        webcamStreamRef.current = stream;
        setWebcamStream(stream);

        const trackSettings = stream.getVideoTracks()[0]?.getSettings();
        if (trackSettings?.deviceId) {
          setActiveDeviceId(trackSettings.deviceId);
        }

        if (!webcamVideoRef.current && typeof document !== 'undefined') {
          const vid = document.createElement('video');
          vid.muted = true;
          vid.playsInline = true;
          vid.autoplay = true;
          webcamVideoRef.current = vid;
        }

        if (webcamVideoRef.current) {
          webcamVideoRef.current.srcObject = stream;
          await webcamVideoRef.current.play().catch(() => {});
        }

        await refreshCameraDevices();
        setWebcamStatus('active');
        setMediaVersion((v) => v + 1);
        return true;
      } catch (err) {
        setWebcamStream(null);
        setWebcamStatus('error');
        setWebcamError(err instanceof Error ? err.message : 'Permission denied');
        return false;
      }
    },
    [activeDeviceId, refreshCameraDevices]
  );

  // Clean up webcam & cached media elements on unmount
  useEffect(() => {
    const imgCache = imageCacheRef.current;
    const vidCache = videoCacheRef.current;
    return () => {
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach((t) => t.stop());
        webcamStreamRef.current = null;
      }
      if (webcamVideoRef.current) {
        webcamVideoRef.current.pause();
        webcamVideoRef.current.srcObject = null;
        webcamVideoRef.current = null;
      }
      imgCache.forEach((entry) => {
        entry.el.src = '';
      });
      imgCache.clear();
      vidCache.forEach((entry) => {
        entry.el.pause();
        entry.el.src = '';
      });
      vidCache.clear();
    };
  }, []);

  // Ensure cached <img> / <video> elements stay synced with current MediaOverlayLayer list
  useEffect(() => {
    const activeIds = new Set(layers.map((l) => l.id));

    // Prune deleted layers
    for (const [id, entry] of imageCacheRef.current.entries()) {
      if (!activeIds.has(id)) {
        entry.el.src = '';
        imageCacheRef.current.delete(id);
      }
    }
    for (const [id, entry] of videoCacheRef.current.entries()) {
      if (!activeIds.has(id)) {
        entry.el.pause();
        entry.el.src = '';
        videoCacheRef.current.delete(id);
      }
    }

    for (const layer of layers) {
      if (layer.kind === 'image' && layer.url) {
        const existing = imageCacheRef.current.get(layer.id);
        if (!existing || existing.url !== layer.url) {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          const entry = { url: layer.url, el: img, ready: false };
          img.onload = () => {
            entry.ready = true;
            setMediaVersion((v) => v + 1);
          };
          img.src = layer.url;
          imageCacheRef.current.set(layer.id, entry);
        }
      } else if (layer.kind === 'video' && layer.url) {
        const existing = videoCacheRef.current.get(layer.id);
        if (!existing || existing.url !== layer.url) {
          if (existing) {
            existing.el.pause();
            existing.el.src = '';
          }
          const vid = document.createElement('video');
          vid.playsInline = true;
          vid.preload = 'auto';
          vid.crossOrigin = 'anonymous';
          vid.muted = layer.muted !== false;
          vid.loop = layer.loop !== false;
          const entry = { url: layer.url, el: vid, ready: false };
          vid.onloadeddata = () => {
            entry.ready = true;
            setMediaVersion((v) => v + 1);
          };
          vid.onseeked = () => {
            setMediaVersion((v) => v + 1);
          };
          vid.src = layer.url;
          vid.load();
          videoCacheRef.current.set(layer.id, entry);
        } else {
          existing.el.muted = layer.muted !== false;
          existing.el.loop = layer.loop !== false;
        }
      }
    }
  }, [layers]);

  const drawables = useMemo(() => {
    void mediaVersion;
    const map: Record<string, HTMLImageElement | HTMLVideoElement | null> = {};
    for (const layer of layers) {
      if (layer.kind === 'webcam') {
        if (layer.url) {
          map[layer.id] = videoCacheRef.current.get(layer.id)?.el ?? null;
        } else {
          map[layer.id] = webcamStatus === 'active' ? webcamVideoRef.current : null;
        }
      } else if (layer.kind === 'image') {
        const entry = imageCacheRef.current.get(layer.id);
        map[layer.id] = entry && entry.ready ? entry.el : null;
      } else if (layer.kind === 'video') {
        map[layer.id] = videoCacheRef.current.get(layer.id)?.el ?? null;
      }
    }
    return map;
  }, [layers, webcamStatus, mediaVersion]);

  const syncVideoOverlays = useCallback(
    (currentTime: number, isPlaying: boolean, playbackRate: number) => {
      for (const layer of layers) {
        const shouldUseVideoCache = layer.kind === 'video' || (layer.kind === 'webcam' && Boolean(layer.url));
        if (!shouldUseVideoCache) continue;
        const entry = videoCacheRef.current.get(layer.id);
        const vid = entry?.el;
        if (!vid || vid.readyState < 1) continue;

        vid.muted = layer.muted !== false;
        vid.loop = layer.loop !== false;
        vid.playbackRate = playbackRate;

        const visibleNow = isMediaOverlayActiveAtTime(layer, currentTime);
        if (!visibleNow) {
          if (!vid.paused) vid.pause();
          continue;
        }

        const clipStart = layer.alwaysVisible !== false ? 0 : layer.startTime ?? 0;
        const srcOffset = Math.max(0, layer.sourceOffset ?? 0);
        const rawLocal = Math.max(0, srcOffset + (currentTime - clipStart));
        const vidDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
        if (vidDur > 0) {
          const targetT = layer.loop !== false ? rawLocal % vidDur : Math.min(vidDur - 0.02, rawLocal);
          if (isPlaying) {
            if (vid.paused) {
              if (Math.abs(vid.currentTime - targetT) > 0.18) {
                vid.currentTime = targetT;
              }
              vid.play().catch(() => {});
            } else if (Math.abs(vid.currentTime - targetT) > 0.35) {
              vid.currentTime = targetT;
            }
          } else {
            if (!vid.paused) vid.pause();
            if (Math.abs(vid.currentTime - targetT) > 0.04 && !vid.seeking) {
              vid.currentTime = targetT;
            }
          }
        }
      }
    },
    [layers]
  );

  const hasLiveMediaOverlay = useMemo(() => {
    return layers.some(
      (l) => l.visible && ((l.kind === 'webcam' && !l.url && webcamStatus === 'active') || l.kind === 'video' || (l.kind === 'webcam' && Boolean(l.url)))
    );
  }, [layers, webcamStatus]);

  return {
    webcamStream,
    webcamStatus,
    webcamError,
    webcamVideoElement: webcamVideoRef.current,
    cameraDevices,
    activeDeviceId,
    mediaVersion,
    drawables,
    hasLiveMediaOverlay,
    refreshCameraDevices,
    startWebcam,
    stopWebcam,
    syncVideoOverlays,
  };
}
