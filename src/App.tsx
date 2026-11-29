import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { ExportModal } from './components/ExportModal';
import { InspectorSidebar } from './components/InspectorSidebar';
import { LicenseModal } from './components/LicenseModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PreviewStage } from './components/PreviewStage';
import { SaveProjectModal } from './components/SaveProjectModal';
import { SourceHub } from './components/SourceHub';
import { TimelineEditor } from './components/TimelineEditor';
import { TopBar } from './components/TopBar';
import { probeVideoMetadata, RecorderOptions, useScreenRecorder } from './hooks/useScreenRecorder';
import { useVideoExporter } from './hooks/useVideoExporter';
import {
  activateLicenseKey,
  hydrateAndSyncLicense,
  readLicenseSync,
  StoredLicenseRecord,
} from './utils/license';
import { translations } from './i18n/translations';
import {
  BackgroundConfig,
  CursorConfig,
  CursorPoint,
  FrameConfig,
  InspectorTab,
  Language,
  OverlayEffectSegment,
  SavedProjectSummary,
  StudioNotification,
  VideoClipSegment,
  VideoSource,
  WhooshSoundType,
  ZoomSegment,
} from './types/studio';
import {
  deleteProjectFromDB,
  generateProjectThumbnail,
  listSavedProjects,
  loadProjectFromDB,
  saveProjectToDB,
} from './utils/projectStorage';
import { playClickSoundEffect } from './utils/clickSound';
import { playWhooshSoundEffect } from './utils/whooshSound';
import {
  applyClipTrimAndShiftEffects,
  buildEditedClipSpans,
  createCenteredTimeRange,
  createInitialClipSegments,
  deleteClipAndShiftEffects,
  editedTimeToSourceTime,
  getEditedDuration,
  splitClipAtEditedTime,
} from './utils/timelineClips';
import {
  captureVideoFrameToCache,
  clearCachedVideoFrame,
} from './utils/videoFrameCache';

interface EditorSnapshot {
  clipSegments: VideoClipSegment[];
  selectedClipId: string | null;
  zoomSegments: ZoomSegment[];
  selectedSegmentId: string | null;
  overlaySegments: OverlayEffectSegment[];
  selectedOverlayId: string | null;
  frame: FrameConfig;
  background: BackgroundConfig;
  cursor: CursorConfig;
  cursorTrack: CursorPoint[] | undefined;
}
import {
  DEFAULT_BACKGROUND_CONFIG,
  DEFAULT_CURSOR_CONFIG,
  DEFAULT_FRAME_CONFIG,
} from './utils/presets';
import {
  createSampleZoomSegments,
  SAMPLE_CURSOR_TRACK,
  SAMPLE_DURATION,
  SAMPLE_HEIGHT,
  SAMPLE_WIDTH,
} from './utils/sampleGenerator';

export default function App() {
  const [lang, setLang] = useState<Language>('ar');
  const t = translations[lang];

  // Sync HTML dir and lang attributes
  useEffect(() => {
    document.documentElement.lang = lang === 'ar' ? 'ar-u-nu-latn' : 'en';
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Project Source & Playback
  const [source, setSource] = useState<VideoSource | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [videoFrameVersion, setVideoFrameVersion] = useState(0);

  // Studio Editing State
  const [clipSegments, setClipSegments] = useState<VideoClipSegment[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [zoomSegments, setZoomSegments] = useState<ZoomSegment[]>([]);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [overlaySegments, setOverlaySegments] = useState<OverlayEffectSegment[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [keyboardTarget, setKeyboardTarget] = useState<'clip' | 'zoom' | 'overlay' | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>('zoom');
  const [isPickingFocus, setIsPickingFocus] = useState(false);
  const [isTracingCursor, setIsTracingCursor] = useState(false);
  const [isAutoTracingCursor, setIsAutoTracingCursor] = useState(false);

  const [frame, setFrame] = useState<FrameConfig>(DEFAULT_FRAME_CONFIG);
  const [background, setBackground] = useState<BackgroundConfig>(DEFAULT_BACKGROUND_CONFIG);
  const [cursor, setCursor] = useState<CursorConfig>(DEFAULT_CURSOR_CONFIG);
  const [bgImageElement, setBgImageElement] = useState<HTMLImageElement | null>(null);

  // Modals & Notices
  const [showSourceModal, setShowSourceModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [license, setLicense] = useState<StoredLicenseRecord | null>(() => readLicenseSync());
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [lockedFeatureName, setLockedFeatureName] = useState<string | null>(null);
  const isPro = Boolean(license);
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeProjectName, setActiveProjectName] = useState<string>('');
  const [notifications, setNotifications] = useState<StudioNotification[]>([]);

  // Undo / Redo History
  const [pastHistory, setPastHistory] = useState<EditorSnapshot[]>([]);
  const [futureHistory, setFutureHistory] = useState<EditorSnapshot[]>([]);
  const lastHistoryPushRef = useRef<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafPlaybackRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const pendingSeekTimeRef = useRef<number | null>(null);
  const seekStartedAtRef = useRef<number>(0);

  // Auto-save & safe close-flush refs
  const activeProjectIdRef = useRef<string | null>(null);
  const savedMediaSignatureRef = useRef<{
    id: string;
    sourceUrl: string;
    bgImageUrl: string | null;
  } | null>(null);
  const saveQueueRef = useRef<Promise<SavedProjectSummary | null>>(Promise.resolve(null));
  const autoSaveTimerRef = useRef<number | null>(null);
  const editEpochRef = useRef<number>(0);
  const hasDirtyChangesRef = useRef<boolean>(false);
  const hasUserEditedProjectRef = useRef<boolean>(false);
  const lastObservedSourceUrlRef = useRef<string | null>(null);
  const skipNextEditDetectionRef = useRef<boolean>(false);

  const currentTimeRef = useRef<number>(0);
  currentTimeRef.current = currentTime;

  const latestEditorStateRef = useRef({
    source,
    currentTime,
    clipSegments,
    zoomSegments,
    overlaySegments,
    frame,
    background,
    cursor,
    bgImageElement,
    activeProjectName,
  });
  latestEditorStateRef.current = {
    source,
    currentTime,
    clipSegments,
    zoomSegments,
    overlaySegments,
    frame,
    background,
    cursor,
    bgImageElement,
    activeProjectName,
  };

  const createSnapshot = useCallback((): EditorSnapshot => {
    return {
      clipSegments,
      selectedClipId,
      zoomSegments,
      selectedSegmentId,
      overlaySegments,
      selectedOverlayId,
      frame,
      background,
      cursor,
      cursorTrack: source?.cursorTrack,
    };
  }, [
    clipSegments,
    selectedClipId,
    zoomSegments,
    selectedSegmentId,
    overlaySegments,
    selectedOverlayId,
    frame,
    background,
    cursor,
    source?.cursorTrack,
  ]);

  const recordUndoCheckpoint = useCallback(
    (coalesceMs = 0) => {
      const now = performance.now();
      if (coalesceMs > 0 && now - lastHistoryPushRef.current < coalesceMs) {
        return;
      }
      lastHistoryPushRef.current = now;
      const snap = createSnapshot();
      setPastHistory((prev) => [...prev.slice(-49), snap]);
      setFutureHistory([]);
    },
    [createSnapshot]
  );

  const applySnapshot = useCallback((snap: EditorSnapshot) => {
    setClipSegments(snap.clipSegments);
    setSelectedClipId(snap.selectedClipId);
    setZoomSegments(snap.zoomSegments);
    setSelectedSegmentId(snap.selectedSegmentId);
    setOverlaySegments(snap.overlaySegments);
    setSelectedOverlayId(snap.selectedOverlayId);
    setFrame(snap.frame);
    setBackground(snap.background);
    setCursor(snap.cursor);
    setSource((curr) => (curr ? { ...curr, cursorTrack: snap.cursorTrack } : curr));
  }, []);

  const handleUndo = useCallback(() => {
    if (pastHistory.length === 0) return;
    const prevSnap = pastHistory[pastHistory.length - 1];
    const currentSnap = createSnapshot();
    setPastHistory((prev) => prev.slice(0, -1));
    setFutureHistory((prev) => [...prev.slice(-49), currentSnap]);
    applySnapshot(prevSnap);
  }, [pastHistory, createSnapshot, applySnapshot]);

  const handleRedo = useCallback(() => {
    if (futureHistory.length === 0) return;
    const nextSnap = futureHistory[futureHistory.length - 1];
    const currentSnap = createSnapshot();
    setFutureHistory((prev) => prev.slice(0, -1));
    setPastHistory((prev) => [...prev.slice(-49), currentSnap]);
    applySnapshot(nextSnap);
  }, [futureHistory, createSnapshot, applySnapshot]);

  const pushNotice = useCallback((tone: StudioNotification['tone'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setNotifications((prev) => [...prev.slice(-2), { id, tone, message }]);
  }, []);

  const dismissNotice = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const refreshSavedProjects = useCallback(async () => {
    try {
      const items = await listSavedProjects();
      setSavedProjects(items);
    } catch {
      // Ignore IndexedDB unavailability in restricted private contexts
    }
  }, []);

  useEffect(() => {
    refreshSavedProjects();
  }, [refreshSavedProjects]);

  useEffect(() => {
    let mounted = true;
    hydrateAndSyncLicense().then((synced) => {
      if (mounted && synced) {
        setLicense(synced);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const openLicenseModal = useCallback((featureLabel?: string) => {
    setLockedFeatureName(featureLabel || null);
    setShowLicenseModal(true);
  }, []);

  const handleActivateLicense = useCallback(
    async (rawKey: string) => {
      const res = await activateLicenseKey(rawKey);
      if (res.valid && res.record) {
        setLicense(res.record);
        pushNotice('success', t.licenseSuccessTitle);
        return true;
      }
      return false;
    },
    [pushNotice, t.licenseSuccessTitle]
  );

  const enqueueProjectSave = useCallback(
    (opts: {
      reason: 'auto' | 'manual';
      overrideName?: string;
      asNewCopy?: boolean;
      snapshotOverride?: typeof latestEditorStateRef.current;
      targetIdOverride?: string | null;
      userEditedOverride?: boolean;
    }) => {
      const snap = opts.snapshotOverride || latestEditorStateRef.current;
      if (!snap.source) {
        return saveQueueRef.current.catch(() => null);
      }

      const userEdited =
        opts.userEditedOverride !== undefined
          ? opts.userEditedOverride
          : hasUserEditedProjectRef.current;

      const currentIdRef =
        opts.targetIdOverride !== undefined
          ? opts.targetIdOverride
          : activeProjectIdRef.current;

      if (
        opts.reason === 'auto' &&
        snap.source.origin === 'sample' &&
        !currentIdRef &&
        !userEdited
      ) {
        return saveQueueRef.current.catch(() => null);
      }

      const preAssignedId =
        opts.asNewCopy || !currentIdRef
          ? `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : currentIdRef;

      if (!opts.snapshotOverride && !opts.asNewCopy) {
        activeProjectIdRef.current = preAssignedId;
      }

      const capturedEpoch = editEpochRef.current;
      const sig = savedMediaSignatureRef.current;

      const skipVideoBlob = Boolean(
        !opts.asNewCopy &&
          sig &&
          sig.id === preAssignedId &&
          sig.sourceUrl === snap.source.url
      );
      const skipBgBlob = Boolean(
        !opts.asNewCopy &&
          sig &&
          sig.id === preAssignedId &&
          sig.bgImageUrl === snap.background.imageUrl
      );

      const resolvedName =
        opts.overrideName !== undefined
          ? opts.overrideName
          : snap.activeProjectName || snap.source.name.replace(/\.[^/.]+$/, '');

      const thumbCursorTime = editedTimeToSourceTime(
        snap.currentTime,
        snap.clipSegments,
        snap.source.duration
      ).sourceTime;

      const thumb = generateProjectThumbnail({
        source: snap.source,
        videoElement: opts.snapshotOverride ? null : videoRef.current,
        currentTime: snap.currentTime,
        cursorTime: thumbCursorTime,
        zoomSegments: snap.zoomSegments,
        overlaySegments: snap.overlaySegments,
        background: snap.background,
        frame: snap.frame,
        cursor: snap.cursor,
        bgImageElement: snap.bgImageElement,
      });

      const task = saveQueueRef.current
        .catch(() => null)
        .then(async () => {
          if (!snap.source) return null;

          const saved = await saveProjectToDB({
            existingId: preAssignedId,
            name: resolvedName,
            source: snap.source,
            clipSegments: snap.clipSegments,
            zoomSegments: snap.zoomSegments,
            overlaySegments: snap.overlaySegments,
            frame: snap.frame,
            background: snap.background,
            cursor: snap.cursor,
            thumbnailDataUrl: thumb,
            skipVideoBlob,
            skipBgBlob,
          });

          const isStillActiveSource =
            latestEditorStateRef.current.source?.url === snap.source.url;

          if (isStillActiveSource) {
            activeProjectIdRef.current = saved.id;
            savedMediaSignatureRef.current = {
              id: saved.id,
              sourceUrl: snap.source.url,
              bgImageUrl: snap.background.imageUrl,
            };

            if (editEpochRef.current === capturedEpoch) {
              hasDirtyChangesRef.current = false;
            }

            setActiveProjectId(saved.id);
            if (opts.overrideName !== undefined || opts.asNewCopy) {
              skipNextEditDetectionRef.current = true;
              setActiveProjectName(saved.name);
            }
          }

          await refreshSavedProjects();
          return saved;
        });

      saveQueueRef.current = task.catch(() => null);
      return task;
    },
    [refreshSavedProjects]
  );

  const flushPendingProjectSave = useCallback(async () => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    const snap = latestEditorStateRef.current;
    if (!snap.source) {
      await saveQueueRef.current.catch(() => null);
      return;
    }

    const needsSave =
      hasDirtyChangesRef.current ||
      (!activeProjectIdRef.current && snap.source.origin !== 'sample');

    if (needsSave) {
      await enqueueProjectSave({ reason: 'auto' }).catch(() => null);
    } else {
      await saveQueueRef.current.catch(() => null);
    }
  }, [enqueueProjectSave]);

  // Automatic background save on new recordings/uploads & debounced save on edits
  useEffect(() => {
    if (!source) {
      lastObservedSourceUrlRef.current = null;
      return;
    }

    if (source.url !== lastObservedSourceUrlRef.current) {
      lastObservedSourceUrlRef.current = source.url;
      if (
        (source.origin === 'recorded' || source.origin === 'uploaded') &&
        !activeProjectIdRef.current
      ) {
        hasDirtyChangesRef.current = true;
        void enqueueProjectSave({ reason: 'auto' }).catch(() => {});
      }
      return;
    }

    if (skipNextEditDetectionRef.current) {
      skipNextEditDetectionRef.current = false;
      return;
    }

    hasUserEditedProjectRef.current = true;
    hasDirtyChangesRef.current = true;
    editEpochRef.current += 1;

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void flushPendingProjectSave();
    }, 900);
  }, [
    source,
    clipSegments,
    zoomSegments,
    overlaySegments,
    frame,
    background,
    cursor,
    activeProjectName,
    enqueueProjectSave,
    flushPendingProjectSave,
  ]);

  // Auto-save flush on Electron X-close, unexpected browser exit, tab hide, or pagehide
  useEffect(() => {
    const kadrDesktop = (
      window as unknown as {
        kadrDesktop?: {
          onBeforeClose?: (cb: () => void) => () => void;
          notifyCloseReady?: () => void;
        };
      }
    ).kadrDesktop;

    const cleanupElectronClose = kadrDesktop?.onBeforeClose?.(() => {
      void flushPendingProjectSave().finally(() => {
        kadrDesktop.notifyCloseReady?.();
      });
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingProjectSave();
      }
    };
    const handleExitFlush = () => {
      void flushPendingProjectSave();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleExitFlush);
    window.addEventListener('beforeunload', handleExitFlush);

    return () => {
      cleanupElectronClose?.();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleExitFlush);
      window.removeEventListener('beforeunload', handleExitFlush);
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [flushPendingProjectSave]);

  const handleLoadNewSource = useCallback(
    (nextSource: VideoSource, initialZooms: ZoomSegment[] = []) => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      if (hasDirtyChangesRef.current && latestEditorStateRef.current.source) {
        void enqueueProjectSave({
          reason: 'auto',
          snapshotOverride: latestEditorStateRef.current,
          targetIdOverride: activeProjectIdRef.current,
          userEditedOverride: hasUserEditedProjectRef.current,
        });
      }

      activeProjectIdRef.current = null;
      savedMediaSignatureRef.current = null;
      hasUserEditedProjectRef.current = false;
      hasDirtyChangesRef.current = nextSource.origin === 'recorded' || nextSource.origin === 'uploaded';
      skipNextEditDetectionRef.current = false;

      pendingSeekTimeRef.current = null;
      seekStartedAtRef.current = 0;
      clearCachedVideoFrame();

      setIsPlaying(false);
      setCurrentTime(0);
      setSource((prev) => {
        const oldUrl = prev?.url;
        if (oldUrl && oldUrl.startsWith('blob:')) {
          saveQueueRef.current.finally(() => URL.revokeObjectURL(oldUrl));
        }
        return nextSource;
      });
      const initialClips = createInitialClipSegments(nextSource.duration);
      setClipSegments(initialClips);
      setSelectedClipId(initialClips[0]?.id || null);
      setZoomSegments(initialZooms);
      setSelectedSegmentId(initialZooms[0]?.id || null);
      setOverlaySegments([]);
      setSelectedOverlayId(null);
      setActiveProjectId(null);
      setActiveProjectName(nextSource.name.replace(/\.[^/.]+$/, ''));
      setPastHistory([]);
      setFutureHistory([]);
      setShowSourceModal(false);
      setIsPickingFocus(false);
      setIsTracingCursor(false);
    },
    [enqueueProjectSave]
  );

  const handleSaveProject = useCallback(
    async (projectName: string, asNewCopy: boolean) => {
      if (!source) return;
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      setIsSavingProject(true);
      try {
        const saved = await enqueueProjectSave({
          reason: 'manual',
          overrideName: projectName,
          asNewCopy,
        });
        if (saved) {
          setShowSaveModal(false);
          pushNotice('success', t.projectSavedNotice);
        }
      } catch {
        pushNotice('error', t.projectLoadError);
      } finally {
        setIsSavingProject(false);
      }
    },
    [source, enqueueProjectSave, pushNotice, t.projectSavedNotice, t.projectLoadError]
  );

  const handleOpenSavedProject = useCallback(
    async (id: string) => {
      try {
        if (hasDirtyChangesRef.current && latestEditorStateRef.current.source) {
          await flushPendingProjectSave();
        }
        const loaded = await loadProjectFromDB(id);
        if (!loaded) return;

        if (autoSaveTimerRef.current !== null) {
          window.clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }

        activeProjectIdRef.current = loaded.summary.id;
        savedMediaSignatureRef.current = {
          id: loaded.summary.id,
          sourceUrl: loaded.source.url,
          bgImageUrl: loaded.bgImageUrl,
        };
        hasUserEditedProjectRef.current = false;
        hasDirtyChangesRef.current = false;
        skipNextEditDetectionRef.current = true;

        pendingSeekTimeRef.current = null;
        seekStartedAtRef.current = 0;
        clearCachedVideoFrame();

        setIsPlaying(false);
        setCurrentTime(0);
        setSource((prev) => {
          const oldUrl = prev?.url;
          if (oldUrl && oldUrl.startsWith('blob:')) {
            saveQueueRef.current.finally(() => URL.revokeObjectURL(oldUrl));
          }
          return loaded.source;
        });

        if (loaded.bgImageUrl) {
          const img = new Image();
          img.onload = () => setBgImageElement(img);
          img.src = loaded.bgImageUrl;
        } else {
          setBgImageElement(null);
        }

        setBackground((prev) => {
          if (prev.imageUrl && prev.imageUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prev.imageUrl);
          }
          return {
            ...loaded.summary.background,
            imageUrl: loaded.bgImageUrl,
          };
        });
        setFrame({ ...DEFAULT_FRAME_CONFIG, ...loaded.summary.frame });
        setCursor({ ...DEFAULT_CURSOR_CONFIG, ...loaded.summary.cursor });
        const loadedClips =
          loaded.summary.clipSegments && loaded.summary.clipSegments.length > 0
            ? loaded.summary.clipSegments
            : createInitialClipSegments(loaded.source.duration);
        const loadedOverlays = loaded.summary.overlaySegments || [];
        setClipSegments(loadedClips);
        setSelectedClipId(loadedClips[0]?.id || null);
        setZoomSegments(loaded.summary.zoomSegments);
        setSelectedSegmentId(loaded.summary.zoomSegments[0]?.id || null);
        setOverlaySegments(loadedOverlays);
        setSelectedOverlayId(loadedOverlays[0]?.id || null);
        setActiveProjectId(loaded.summary.id);
        setActiveProjectName(loaded.summary.name);
        setPastHistory([]);
        setFutureHistory([]);
        setShowSourceModal(false);
        setIsPickingFocus(false);
        setIsTracingCursor(false);
      } catch {
        pushNotice('error', t.projectLoadError);
      }
    },
    [flushPendingProjectSave, pushNotice, t.projectLoadError]
  );

  const handleDeleteSavedProject = useCallback(
    async (id: string) => {
      try {
        await deleteProjectFromDB(id);
        if (activeProjectId === id || activeProjectIdRef.current === id) {
          activeProjectIdRef.current = null;
          savedMediaSignatureRef.current = null;
          setActiveProjectId(null);
        }
        await refreshSavedProjects();
      } catch {
        // Ignore deletion error
      }
    },
    [activeProjectId, refreshSavedProjects]
  );

  // Screen Recorder Hook
  const recorder = useScreenRecorder({
    onComplete: (recordedSource) => {
      handleLoadNewSource(recordedSource, []);
    },
    onNotice: (tone, msgKey) => {
      pushNotice(tone, translations[lang][msgKey]);
    },
  });

  const handleStartRecording = useCallback(
    (opts: RecorderOptions) => {
      recorder.startRecording({
        ...opts,
        fps: isPro ? opts.fps : 30,
        quality: isPro ? opts.quality : 'medium',
        maxDurationSeconds: isPro ? undefined : 60,
        onMaxDurationReached: isPro
          ? undefined
          : () => pushNotice('warning', t.recordingLimitReachedNotice),
      });
    },
    [isPro, pushNotice, recorder, t.recordingLimitReachedNotice]
  );

  // Video Exporter Hook
  const exporter = useVideoExporter();

  // Upload Video File Handler
  const handleUploadFile = useCallback(
    async (file: File) => {
      const url = URL.createObjectURL(file);
      try {
        const meta = await probeVideoMetadata(url, 5);
        handleLoadNewSource(
          {
            url,
            name: file.name,
            width: meta.width,
            height: meta.height,
            duration: meta.duration,
            hasAudio: meta.hasAudio,
            origin: 'uploaded',
          },
          []
        );
      } catch {
        URL.revokeObjectURL(url);
        pushNotice('error', t.fileDecodeError);
      }
    },
    [handleLoadNewSource, pushNotice, t.fileDecodeError]
  );

  // Instant Interactive Sample Walkthrough
  const handleLoadSample = useCallback(() => {
    const sampleZooms = createSampleZoomSegments();
    handleLoadNewSource(
      {
        url: 'sample://zoomix-demo',
        name: 'zoomix-demo.webm',
        width: SAMPLE_WIDTH,
        height: SAMPLE_HEIGHT,
        duration: SAMPLE_DURATION,
        hasAudio: false,
        origin: 'sample',
        cursorTrack: SAMPLE_CURSOR_TRACK,
      },
      sampleZooms
    );
  }, [handleLoadNewSource]);

  // Upload Custom Background Image
  const handleUploadBgImage = useCallback(
    (file: File) => {
      recordUndoCheckpoint();
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        setBgImageElement(img);
        setBackground((prev) => {
          if (prev.imageUrl && prev.imageUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prev.imageUrl);
          }
          return { ...prev, type: 'image', imageUrl: url };
        });
      };
      img.src = url;
    },
    [recordUndoCheckpoint]
  );

  // Sync hidden <video> element for uploaded/recorded clips
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !source || source.origin === 'sample') return;
    video.src = source.url;
    video.playbackRate = playbackRate;
    video.muted = isMuted;
    video.load();
  }, [source]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const editedDuration = source ? getEditedDuration(clipSegments, source.duration) : 1;
  const currentSourceTime = source
    ? editedTimeToSourceTime(currentTime, clipSegments, source.duration).sourceTime
    : 0;
  const canSplitAtPlayhead = Boolean(
    source && splitClipAtEditedTime(clipSegments, currentTime)
  );

  // Playback Loop (for both <video> and virtual sample across edited clips)
  useEffect(() => {
    if (!isPlaying || !source) {
      if (rafPlaybackRef.current !== null) {
        cancelAnimationFrame(rafPlaybackRef.current);
        rafPlaybackRef.current = null;
      }
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      return;
    }

    const spans = buildEditedClipSpans(
      clipSegments.length > 0 ? clipSegments : createInitialClipSegments(source.duration)
    );
    const totalEditedDur = getEditedDuration(clipSegments, source.duration);
    const startMap = editedTimeToSourceTime(currentTimeRef.current, clipSegments, source.duration);
    let activeClipIdx = startMap.span.index;

    lastFrameTimeRef.current = performance.now();

    if (source.origin !== 'sample' && videoRef.current) {
      if (Math.abs(videoRef.current.currentTime - startMap.sourceTime) > 0.06) {
        videoRef.current.currentTime = startMap.sourceTime;
      }
      videoRef.current.play().catch(() => {
        setIsPlaying(false);
      });
    }

    const tick = (now: number) => {
      const dt = (now - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = now;

      if (source.origin === 'sample') {
        setCurrentTime((prev) => {
          const next = prev + dt * playbackRate;
          if (next >= totalEditedDur) {
            setIsPlaying(false);
            return totalEditedDur;
          }
          return next;
        });
      } else if (videoRef.current) {
        const video = videoRef.current;
        const activeSpan = spans[activeClipIdx] || spans[spans.length - 1];
        if (!video.seeking) {
          const vt = video.currentTime;
          if (vt >= activeSpan.clip.sourceEnd - 0.03) {
            if (activeClipIdx < spans.length - 1) {
              activeClipIdx += 1;
              const nextSpan = spans[activeClipIdx];
              video.currentTime = nextSpan.clip.sourceStart;
              setCurrentTime(nextSpan.editedStart);
            } else {
              setCurrentTime(totalEditedDur);
              setIsPlaying(false);
              return;
            }
          } else {
            const localOffset = Math.max(
              0,
              Math.min(activeSpan.duration, vt - activeSpan.clip.sourceStart)
            );
            setCurrentTime(Math.min(totalEditedDur, activeSpan.editedStart + localOffset));
            if (video.ended) {
              setIsPlaying(false);
              return;
            }
          }
        }
      }

      rafPlaybackRef.current = requestAnimationFrame(tick);
    };

    rafPlaybackRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafPlaybackRef.current !== null) {
        cancelAnimationFrame(rafPlaybackRef.current);
        rafPlaybackRef.current = null;
      }
    };
  }, [isPlaying, source, playbackRate, clipSegments]);

  // Play click & zoom whoosh sounds during live preview playback
  const lastPreviewTimeRef = useRef<number>(0);
  const lastPreviewSourceTimeRef = useRef<number>(0);
  const wasPlayingRef = useRef<boolean>(false);
  useEffect(() => {
    const justStarted = isPlaying && !wasPlayingRef.current;
    wasPlayingRef.current = isPlaying;

    if (!isPlaying) {
      lastPreviewTimeRef.current = currentTime;
      lastPreviewSourceTimeRef.current = currentSourceTime;
      return;
    }

    const prevT = justStarted ? currentTime - 0.001 : lastPreviewTimeRef.current;
    const prevSourceT = justStarted ? currentSourceTime - 0.001 : lastPreviewSourceTimeRef.current;
    lastPreviewTimeRef.current = currentTime;
    lastPreviewSourceTimeRef.current = currentSourceTime;

    if (isMuted) return;

    if (
      cursor.clickSound &&
      source?.cursorTrack?.length &&
      currentSourceTime > prevSourceT &&
      currentSourceTime - prevSourceT < 0.35
    ) {
      const hasClick = source.cursorTrack.some(
        (pt) => pt.isClick && pt.time > prevSourceT && pt.time <= currentSourceTime
      );
      if (hasClick) {
        playClickSoundEffect();
      }
    }

    if (currentTime > prevT && currentTime - prevT < 0.35) {
      for (const seg of zoomSegments) {
        if (!seg.whooshSound || seg.whooshSound === 'none') continue;
        const segLen = Math.max(0.1, seg.endTime - seg.startTime);
        const ramp = Math.min(seg.transitionDuration, segLen * 0.45);
        const outStart = Math.max(seg.startTime, seg.endTime - ramp);
        const vol = seg.whooshVolume ?? 0.65;
        const effectiveDuration = ramp / Math.max(0.25, playbackRate);

        if (seg.startTime > prevT && seg.startTime <= currentTime) {
          playWhooshSoundEffect({
            type: seg.whooshSound,
            direction: 'in',
            durationSec: effectiveDuration,
            volume: vol,
          });
        }
        if (outStart > prevT && outStart <= currentTime) {
          playWhooshSoundEffect({
            type: seg.whooshSound,
            direction: 'out',
            durationSec: effectiveDuration,
            volume: vol,
          });
        }
      }
    }
  }, [
    isPlaying,
    currentTime,
    currentSourceTime,
    isMuted,
    playbackRate,
    cursor.clickSound,
    source,
    zoomSegments,
  ]);

  const handleSeek = useCallback(
    (time: number) => {
      if (!source) return;
      const totalDur = getEditedDuration(clipSegments, source.duration);
      const clampedEdited = Math.max(0, Math.min(totalDur, time));
      setCurrentTime(clampedEdited);
      const mappedSourceTime = editedTimeToSourceTime(
        clampedEdited,
        clipSegments,
        source.duration
      ).sourceTime;

      const video = videoRef.current;
      if (source.origin !== 'sample' && video) {
        const now = performance.now();
        const seekStalled = now - seekStartedAtRef.current > 450;
        if (video.seeking && !seekStalled) {
          pendingSeekTimeRef.current = mappedSourceTime;
        } else {
          if (!video.seeking && video.readyState >= 2) {
            captureVideoFrameToCache(video, source.url);
          }
          pendingSeekTimeRef.current = null;
          seekStartedAtRef.current = now;
          video.currentTime = mappedSourceTime;
        }
      }
    },
    [source, clipSegments]
  );

  const handleTogglePlay = useCallback(() => {
    if (!source) return;
    if (!isPlaying && currentTime >= editedDuration - 0.05) {
      handleSeek(0);
    }
    setIsPlaying((p) => !p);
  }, [source, isPlaying, currentTime, editedDuration, handleSeek]);

  // Zoom CRUD (Centered on Playhead)
  const handleAddZoomAtPlayhead = useCallback(() => {
    if (!source) return;
    recordUndoCheckpoint();
    const { startTime, endTime } = createCenteredTimeRange(
      currentTime,
      editedDuration,
      Math.min(2.4, editedDuration * 0.4),
      0.8
    );

    const newSeg: ZoomSegment = {
      id: `zoom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      startTime,
      endTime,
      scale: 1.8,
      focusX: 0.5,
      focusY: 0.5,
      transitionDuration: 0.5,
      easing: 'cubic',
    };

    setZoomSegments((prev) => [...prev, newSeg]);
    setSelectedSegmentId(newSeg.id);
    setSelectedOverlayId(null);
    setKeyboardTarget('zoom');
    setActiveTab('zoom');
  }, [source, currentTime, editedDuration, recordUndoCheckpoint]);

  const handleUpdateSegment = useCallback(
    (id: string, patch: Partial<ZoomSegment>) => {
      recordUndoCheckpoint(450);
      setZoomSegments((prev) =>
        prev.map((seg) => (seg.id === id ? { ...seg, ...patch } : seg))
      );
    },
    [recordUndoCheckpoint]
  );

  const handleDeleteSegment = useCallback(
    (id: string) => {
      recordUndoCheckpoint();
      setZoomSegments((prev) => prev.filter((s) => s.id !== id));
      if (selectedSegmentId === id) {
        setSelectedSegmentId(null);
        setIsPickingFocus(false);
        setKeyboardTarget((curr) => (curr === 'zoom' ? null : curr));
      }
    },
    [selectedSegmentId, recordUndoCheckpoint]
  );

  const handleDuplicateSegment = useCallback(
    (id: string) => {
      if (!source) return;
      const target = zoomSegments.find((s) => s.id === id);
      if (!target) return;
      const len = target.endTime - target.startTime;
      const nextStart = Math.min(editedDuration - len, target.endTime + 0.3);
      if (nextStart <= target.startTime) return;

      recordUndoCheckpoint();
      const copy: ZoomSegment = {
        ...target,
        id: `zoom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        startTime: Number(nextStart.toFixed(2)),
        endTime: Number((nextStart + len).toFixed(2)),
      };
      setZoomSegments((prev) => [...prev, copy]);
      setSelectedSegmentId(copy.id);
      setKeyboardTarget('zoom');
    },
    [source, editedDuration, zoomSegments, recordUndoCheckpoint]
  );

  // Spotlight & Blur CRUD (Centered on Playhead)
  const handleAddSpotlightAtPlayhead = useCallback(() => {
    if (!source) return;
    recordUndoCheckpoint();
    const { startTime, endTime } = createCenteredTimeRange(
      currentTime,
      editedDuration,
      Math.min(2.6, editedDuration * 0.45),
      0.8
    );

    const newOverlay: OverlayEffectSegment = {
      id: `spot-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kind: 'spotlight',
      startTime,
      endTime,
      shape: 'circle',
      x: 0.5,
      y: 0.5,
      width: 0.24,
      height: 0.24,
      intensity: 0.65,
      feather: 10,
      borderRadius: 24,
      transitionDuration: 0.25,
    };

    setOverlaySegments((prev) => [...prev, newOverlay]);
    setSelectedOverlayId(newOverlay.id);
    setSelectedSegmentId(null);
    setKeyboardTarget('overlay');
    setIsPickingFocus(false);
    setActiveTab('effects');
  }, [source, currentTime, editedDuration, recordUndoCheckpoint]);

  const handleAddBlurAtPlayhead = useCallback(() => {
    if (!source) return;
    recordUndoCheckpoint();
    const { startTime, endTime } = createCenteredTimeRange(
      currentTime,
      editedDuration,
      Math.min(2.6, editedDuration * 0.45),
      0.8
    );

    const newOverlay: OverlayEffectSegment = {
      id: `blur-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kind: 'blur',
      startTime,
      endTime,
      shape: 'circle',
      blurTarget: 'inside',
      x: 0.5,
      y: 0.5,
      width: 0.22,
      height: 0.22,
      intensity: 18,
      feather: 6,
      borderRadius: 24,
      transitionDuration: 0.2,
    };

    setOverlaySegments((prev) => [...prev, newOverlay]);
    setSelectedOverlayId(newOverlay.id);
    setSelectedSegmentId(null);
    setKeyboardTarget('overlay');
    setIsPickingFocus(false);
    setActiveTab('effects');
  }, [source, currentTime, editedDuration, recordUndoCheckpoint]);

  const handleUpdateOverlay = useCallback(
    (id: string, patch: Partial<OverlayEffectSegment>) => {
      recordUndoCheckpoint(450);
      setOverlaySegments((prev) =>
        prev.map((seg) => (seg.id === id ? { ...seg, ...patch } : seg))
      );
    },
    [recordUndoCheckpoint]
  );

  const handleDeleteOverlay = useCallback(
    (id: string) => {
      recordUndoCheckpoint();
      setOverlaySegments((prev) => prev.filter((s) => s.id !== id));
      if (selectedOverlayId === id) {
        setSelectedOverlayId(null);
        setKeyboardTarget((curr) => (curr === 'overlay' ? null : curr));
      }
    },
    [selectedOverlayId, recordUndoCheckpoint]
  );

  const handleDuplicateOverlay = useCallback(
    (id: string) => {
      if (!source) return;
      const target = overlaySegments.find((s) => s.id === id);
      if (!target) return;
      const len = target.endTime - target.startTime;
      const nextStart = Math.min(editedDuration - len, target.endTime + 0.3);
      if (nextStart <= target.startTime) return;

      recordUndoCheckpoint();
      const copy: OverlayEffectSegment = {
        ...target,
        id: `${target.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        startTime: Number(nextStart.toFixed(2)),
        endTime: Number((nextStart + len).toFixed(2)),
      };
      setOverlaySegments((prev) => [...prev, copy]);
      setSelectedOverlayId(copy.id);
      setKeyboardTarget('overlay');
    },
    [source, editedDuration, overlaySegments, recordUndoCheckpoint]
  );

  // Clip Split / Trim / Delete
  const handleSplitAtPlayhead = useCallback(() => {
    if (!source) return;
    const nextClips = splitClipAtEditedTime(clipSegments, currentTime);
    if (!nextClips) return;
    recordUndoCheckpoint();
    const spans = buildEditedClipSpans(nextClips);
    const rightSpan = spans.find((s) => s.editedStart >= currentTime - 0.05) || spans[spans.length - 1];
    setClipSegments(nextClips);
    setSelectedClipId(rightSpan?.clip.id || null);
    setKeyboardTarget('clip');
  }, [source, clipSegments, currentTime, recordUndoCheckpoint]);

  const handleTrimClip = useCallback(
    (clipId: string, edge: 'left' | 'right', nextSourceBoundary: number) => {
      if (!source) return;
      const res = applyClipTrimAndShiftEffects(
        clipSegments,
        clipId,
        edge,
        nextSourceBoundary,
        source.duration,
        zoomSegments,
        overlaySegments
      );
      if (!res) return;
      recordUndoCheckpoint(450);
      setClipSegments(res.clips);
      setZoomSegments(res.zoomSegments);
      setOverlaySegments(res.overlaySegments);
      const nextDur = getEditedDuration(res.clips, source.duration);
      if (currentTime > nextDur) {
        handleSeek(nextDur);
      }
    },
    [source, clipSegments, zoomSegments, overlaySegments, currentTime, recordUndoCheckpoint, handleSeek]
  );

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      if (!source) return;
      const res = deleteClipAndShiftEffects(
        clipSegments,
        clipId,
        zoomSegments,
        overlaySegments
      );
      if (!res) return;
      recordUndoCheckpoint();
      setIsPlaying(false);
      setClipSegments(res.clips);
      setZoomSegments(res.zoomSegments);
      setOverlaySegments(res.overlaySegments);
      setSelectedClipId(res.clips[0]?.id || null);
      if (selectedSegmentId && !res.zoomSegments.some((z) => z.id === selectedSegmentId)) {
        setSelectedSegmentId(null);
      }
      if (selectedOverlayId && !res.overlaySegments.some((o) => o.id === selectedOverlayId)) {
        setSelectedOverlayId(null);
      }
      handleSeek(res.newPlayhead);
    },
    [
      source,
      clipSegments,
      zoomSegments,
      overlaySegments,
      selectedSegmentId,
      selectedOverlayId,
      recordUndoCheckpoint,
      handleSeek,
    ]
  );

  // Keyboard Shortcuts: Spacebar Play/Pause, Delete/Backspace selected item, Ctrl+S / Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!source || showExportModal || showSourceModal || showLicenseModal || showSaveModal) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTextField =
        (tag === 'INPUT' &&
          (target as HTMLInputElement).type !== 'range' &&
          (target as HTMLInputElement).type !== 'checkbox') ||
        tag === 'SELECT' ||
        tag === 'TEXTAREA' ||
        Boolean(target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && !isTextField) {
        if (e.code === 'KeyS') {
          e.preventDefault();
          setShowSaveModal(true);
          return;
        }
        if (e.code === 'KeyZ' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if ((e.code === 'KeyZ' && e.shiftKey) || e.code === 'KeyY') {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (!isTextField && (e.code === 'Delete' || e.code === 'Backspace')) {
        if (keyboardTarget === 'clip' && selectedClipId && clipSegments.length > 1) {
          e.preventDefault();
          handleDeleteClip(selectedClipId);
          return;
        }
        if (selectedOverlayId) {
          e.preventDefault();
          handleDeleteOverlay(selectedOverlayId);
          return;
        }
        if (selectedSegmentId) {
          e.preventDefault();
          handleDeleteSegment(selectedSegmentId);
          return;
        }
        if (selectedClipId && clipSegments.length > 1) {
          e.preventDefault();
          handleDeleteClip(selectedClipId);
          return;
        }
      }

      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'Escape' && (isPickingFocus || isTracingCursor)) {
        e.preventDefault();
        setIsPickingFocus(false);
        setIsTracingCursor(false);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    source,
    showExportModal,
    showSourceModal,
    showLicenseModal,
    showSaveModal,
    isPickingFocus,
    isTracingCursor,
    keyboardTarget,
    selectedOverlayId,
    selectedSegmentId,
    selectedClipId,
    clipSegments.length,
    handleTogglePlay,
    handleUndo,
    handleRedo,
    handleDeleteOverlay,
    handleDeleteSegment,
    handleDeleteClip,
  ]);

  const handleTraceCursorPoint = useCallback(
    (x: number, y: number, isClick: boolean) => {
      recordUndoCheckpoint(600);
      const tNow = Number(currentSourceTime.toFixed(2));
      setSource((curr) => {
        if (!curr) return curr;
        const existing = curr.cursorTrack ? [...curr.cursorTrack] : [];
        const filtered = existing.filter((p) => Math.abs(p.time - tNow) > 0.08);
        filtered.push({
          time: tNow,
          x: Number(x.toFixed(3)),
          y: Number(y.toFixed(3)),
          isClick,
        });
        filtered.sort((a, b) => a.time - b.time);
        return { ...curr, cursorTrack: filtered };
      });
    },
    [currentSourceTime, recordUndoCheckpoint]
  );

  const handleStartAutoTraceCursor = useCallback(
    (speed?: number) => {
      if (!source) return;
      if (isTracingCursor) {
        setIsTracingCursor(false);
        setIsAutoTracingCursor(false);
        setIsPlaying(false);
        return;
      }
      if (typeof speed === 'number') {
        setPlaybackRate(speed);
      }
      if (currentTime >= editedDuration - 0.15) {
        handleSeek(0);
      }
      setIsPickingFocus(false);
      setIsTracingCursor(true);
      setIsAutoTracingCursor(true);
      setIsPlaying(true);
    },
    [source, isTracingCursor, currentTime, editedDuration, handleSeek]
  );

  useEffect(() => {
    if (!isPlaying && isAutoTracingCursor) {
      setIsAutoTracingCursor(false);
      setIsTracingCursor(false);
    }
  }, [isPlaying, isAutoTracingCursor]);

  const handleResetStyle = useCallback(() => {
    recordUndoCheckpoint();
    setFrame(DEFAULT_FRAME_CONFIG);
    setBackground(DEFAULT_BACKGROUND_CONFIG);
    setCursor(DEFAULT_CURSOR_CONFIG);
    setBgImageElement(null);
  }, [recordUndoCheckpoint]);

  const selectedSegment = zoomSegments.find((s) => s.id === selectedSegmentId) || null;
  const selectedOverlay = overlaySegments.find((o) => o.id === selectedOverlayId) || null;

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#0B0D12] text-[#F1F3F8] overflow-hidden">
      {/* Hidden video element for uploaded/recorded playback */}
      <video
        ref={videoRef}
        playsInline
        preload="auto"
        className="hidden"
        onLoadedData={() => {
          captureVideoFrameToCache(videoRef.current, source?.url);
          setVideoFrameVersion((v) => v + 1);
        }}
        onCanPlay={() => {
          if (videoRef.current && !videoRef.current.seeking) {
            captureVideoFrameToCache(videoRef.current, source?.url);
            setVideoFrameVersion((v) => v + 1);
          }
        }}
        onSeeked={() => {
          captureVideoFrameToCache(videoRef.current, source?.url);
          setVideoFrameVersion((v) => v + 1);
          const pending = pendingSeekTimeRef.current;
          if (pending !== null && videoRef.current) {
            pendingSeekTimeRef.current = null;
            if (Math.abs(videoRef.current.currentTime - pending) > 0.015) {
              seekStartedAtRef.current = performance.now();
              videoRef.current.currentTime = pending;
            }
          }
        }}
      />

      <TopBar
        t={t}
        lang={lang}
        hasSource={Boolean(source)}
        isPro={isPro}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onOpenSource={() => setShowSourceModal(true)}
        onOpenSaveProject={() => setShowSaveModal(true)}
        onResetStyle={handleResetStyle}
        onOpenExport={() => {
          setIsPlaying(false);
          exporter.resetExportResult();
          setShowExportModal(true);
        }}
        onOpenLicense={() => openLicenseModal()}
      />

      {/* Diagnostic / Compatibility Notices */}
      {notifications.length > 0 && (
        <div className="bg-[#141822] border-b border-[#252B3B] px-5 py-2 space-y-1.5 shrink-0">
          {notifications.map((n) => (
            <div
              key={n.id}
              className="flex items-center justify-between gap-3 text-xs leading-relaxed"
            >
              <div
                className={`flex items-center gap-2 ${
                  n.tone === 'success'
                    ? 'text-[#4ADE80]'
                    : n.tone === 'error'
                    ? 'text-[#FCA5A5]'
                    : 'text-[#FCD34D]'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{n.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissNotice(n.id)}
                className="text-[#98A2B8] hover:text-white p-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Main Studio Workspace */}
      {!source ? (
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <SourceHub
            t={t}
            lang={lang}
            isPro={isPro}
            isRecorderSupported={recorder.isSupported}
            isPolicyBlocked={recorder.isPolicyBlocked}
            isRecording={recorder.isRecording}
            isPaused={recorder.isPaused}
            elapsedSeconds={recorder.elapsedSeconds}
            countdown={recorder.countdown}
            savedProjects={savedProjects}
            activeProjectId={activeProjectId}
            cursor={cursor}
            onUpdateCursor={(patch) => setCursor((prev) => ({ ...prev, ...patch }))}
            onStartRecording={handleStartRecording}
            onStopRecording={recorder.stopRecording}
            onPauseToggle={recorder.togglePause}
            onCancelRecording={recorder.cancelRecording}
            onUploadFile={handleUploadFile}
            onLoadSample={handleLoadSample}
            onOpenProject={handleOpenSavedProject}
            onDeleteProject={handleDeleteSavedProject}
            onRequirePro={(featureLabel) => openLicenseModal(featureLabel)}
          />
        </main>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* Left/Center: Preview Stage + Timeline */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            <PreviewStage
              t={t}
              source={source}
              editedDuration={editedDuration}
              currentTime={currentTime}
              sourceTime={currentSourceTime}
              isPlaying={isPlaying}
              playbackRate={playbackRate}
              isMuted={isMuted}
              zoomSegments={zoomSegments}
              selectedSegment={selectedSegment}
              overlaySegments={overlaySegments}
              selectedOverlay={selectedOverlay}
              background={background}
              frame={frame}
              cursor={cursor}
              bgImageElement={bgImageElement}
              isPickingFocus={isPickingFocus}
              isTracingCursor={isTracingCursor}
              videoFrameVersion={videoFrameVersion}
              videoRef={videoRef}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onChangePlaybackRate={setPlaybackRate}
              onToggleMute={() => setIsMuted((m) => !m)}
              onTogglePickFocus={() => {
                setIsTracingCursor(false);
                setIsPickingFocus((p) => !p);
              }}
              onPickFocusCoordinates={(x, y) => {
                if (selectedSegment) {
                  handleUpdateSegment(selectedSegment.id, {
                    focusX: Number(x.toFixed(3)),
                    focusY: Number(y.toFixed(3)),
                    followCursor: false,
                  });
                }
              }}
              onToggleTraceCursor={() => {
                setIsPickingFocus(false);
                setIsTracingCursor((v) => !v);
              }}
              onTraceCursorPoint={handleTraceCursorPoint}
              onSelectOverlay={(id) => {
                setSelectedOverlayId(id);
                if (id) {
                  setSelectedSegmentId(null);
                  setKeyboardTarget('overlay');
                  setIsPickingFocus(false);
                  setActiveTab('effects');
                }
              }}
              onUpdateOverlay={handleUpdateOverlay}
              onDeleteOverlay={handleDeleteOverlay}
            />

            <TimelineEditor
              t={t}
              duration={editedDuration}
              maxSourceDuration={source.duration}
              currentTime={currentTime}
              clipSegments={clipSegments}
              selectedClipId={selectedClipId}
              zoomSegments={zoomSegments}
              selectedSegmentId={selectedSegmentId}
              overlaySegments={overlaySegments}
              selectedOverlayId={selectedOverlayId}
              canSplitAtPlayhead={canSplitAtPlayhead}
              canUndo={pastHistory.length > 0}
              canRedo={futureHistory.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onOpenSaveProject={() => setShowSaveModal(true)}
              onSeek={handleSeek}
              onSelectClip={(id) => {
                setSelectedClipId(id);
                if (id) {
                  setKeyboardTarget('clip');
                }
              }}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onTrimClip={handleTrimClip}
              onDeleteClip={handleDeleteClip}
              onSelectSegment={(id) => {
                setSelectedSegmentId(id);
                if (id) {
                  setSelectedOverlayId(null);
                  setKeyboardTarget('zoom');
                  setActiveTab('zoom');
                }
              }}
              onUpdateSegment={handleUpdateSegment}
              onAddZoom={handleAddZoomAtPlayhead}
              onDeleteSegment={handleDeleteSegment}
              onAddSpotlight={handleAddSpotlightAtPlayhead}
              onAddBlur={handleAddBlurAtPlayhead}
              onSelectOverlay={(id) => {
                setSelectedOverlayId(id);
                if (id) {
                  setSelectedSegmentId(null);
                  setKeyboardTarget('overlay');
                  setIsPickingFocus(false);
                  setActiveTab('effects');
                }
              }}
              onUpdateOverlay={handleUpdateOverlay}
              onDeleteOverlay={handleDeleteOverlay}
            />
          </div>

          {/* Right/End: Inspector Sidebar */}
          <InspectorSidebar
            t={t}
            lang={lang}
            activeTab={activeTab}
            onChangeTab={setActiveTab}
            duration={editedDuration}
            currentTime={currentTime}
            sourceWidth={source.width}
            sourceHeight={source.height}
            selectedSegment={selectedSegment}
            zoomSegmentsCount={zoomSegments.length}
            isPickingFocus={isPickingFocus}
            onTogglePickFocus={() => {
              setIsTracingCursor(false);
              setIsPickingFocus((p) => !p);
            }}
            onSeek={handleSeek}
            onUpdateSegment={handleUpdateSegment}
            onDuplicateSegment={handleDuplicateSegment}
            onDeleteSegment={handleDeleteSegment}
            onAddZoom={handleAddZoomAtPlayhead}
            onApplyWhooshToAll={(whooshSound: WhooshSoundType, whooshVolume: number) => {
              recordUndoCheckpoint();
              setZoomSegments((prev) =>
                prev.map((seg) => ({ ...seg, whooshSound, whooshVolume }))
              );
            }}
            frame={frame}
            onUpdateFrame={(patch) => {
              recordUndoCheckpoint(450);
              setFrame((prev) => ({ ...prev, ...patch }));
            }}
            background={background}
            onUpdateBackground={(patch) => {
              recordUndoCheckpoint(450);
              setBackground((prev) => ({ ...prev, ...patch }));
            }}
            onUploadBgImage={handleUploadBgImage}
            cursor={cursor}
            onUpdateCursor={(patch) => {
              recordUndoCheckpoint(450);
              setCursor((prev) => ({ ...prev, ...patch }));
            }}
            cursorTrackCount={source.cursorTrack?.length || 0}
            isTracingCursor={isTracingCursor}
            onStartAutoTraceCursor={handleStartAutoTraceCursor}
            onToggleTraceCursor={() => {
              setIsPickingFocus(false);
              setIsAutoTracingCursor(false);
              setIsTracingCursor((v) => !v);
            }}
            onClearCursorTrack={() => {
              recordUndoCheckpoint();
              setSource((curr) => (curr ? { ...curr, cursorTrack: [] } : curr));
            }}
            selectedOverlay={selectedOverlay}
            onUpdateOverlay={handleUpdateOverlay}
            onDuplicateOverlay={handleDuplicateOverlay}
            onDeleteOverlay={handleDeleteOverlay}
            onAddSpotlight={handleAddSpotlightAtPlayhead}
            onAddBlur={handleAddBlurAtPlayhead}
          />
        </div>
      )}

      {/* Replace Source & Saved Projects Modal */}
      {showSourceModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="my-auto w-full">
            <SourceHub
              t={t}
              lang={lang}
              isPro={isPro}
              isModal
              isRecorderSupported={recorder.isSupported}
              isPolicyBlocked={recorder.isPolicyBlocked}
              isRecording={recorder.isRecording}
              isPaused={recorder.isPaused}
              elapsedSeconds={recorder.elapsedSeconds}
              countdown={recorder.countdown}
              savedProjects={savedProjects}
              activeProjectId={activeProjectId}
              cursor={cursor}
              onUpdateCursor={(patch) => setCursor((prev) => ({ ...prev, ...patch }))}
              onStartRecording={handleStartRecording}
              onStopRecording={recorder.stopRecording}
              onPauseToggle={recorder.togglePause}
              onCancelRecording={recorder.cancelRecording}
              onUploadFile={handleUploadFile}
              onLoadSample={handleLoadSample}
              onOpenProject={handleOpenSavedProject}
              onDeleteProject={handleDeleteSavedProject}
              onRequirePro={(featureLabel) => openLicenseModal(featureLabel)}
              onCloseModal={() => setShowSourceModal(false)}
            />
          </div>
        </div>
      )}

      {/* Save Project Modal */}
      {showSaveModal && source && (
        <SaveProjectModal
          t={t}
          initialName={activeProjectName || source.name.replace(/\.[^/.]+$/, '')}
          hasExistingId={Boolean(activeProjectId)}
          isSaving={isSavingProject}
          onSave={handleSaveProject}
          onClose={() => setShowSaveModal(false)}
        />
      )}

      {/* Export Modal */}
      {showExportModal && source && (
        <ExportModal
          t={t}
          isPro={isPro}
          source={source}
          editedDuration={editedDuration}
          frame={frame}
          codecOptions={exporter.codecOptions}
          isExporting={exporter.isExporting}
          progress={exporter.progress}
          remainingSeconds={exporter.remainingSeconds}
          exportedUrl={exporter.exportedUrl}
          exportedFilename={exporter.exportedFilename}
          exportError={exporter.exportError}
          onStartExport={(config) =>
            exporter.startExport({
              source,
              clipSegments,
              zoomSegments,
              overlaySegments,
              background,
              frame,
              cursor,
              bgImageElement,
              config,
              isPro,
            })
          }
          onCancelExport={exporter.cancelExport}
          onDownloadAgain={() => {
            if (exporter.exportedUrl) {
              exporter.triggerDownload(exporter.exportedUrl, exporter.exportedFilename);
            }
          }}
          onRequirePro={(featureLabel) => openLicenseModal(featureLabel)}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {/* Offline License Activation Modal */}
      {showLicenseModal && (
        <LicenseModal
          t={t}
          lang={lang}
          isPro={isPro}
          activeKey={license?.key ?? null}
          lockedFeatureName={lockedFeatureName}
          onActivate={handleActivateLicense}
          onClose={() => {
            setShowLicenseModal(false);
            setLockedFeatureName(null);
          }}
        />
      )}

      <OfflineIndicator lang={lang} />
    </div>
  );
}
