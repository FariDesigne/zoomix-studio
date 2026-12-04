import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { ExportModal } from './components/ExportModal';
import { InspectorSidebar } from './components/InspectorSidebar';
import { LicenseModal } from './components/LicenseModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PreviewStage } from './components/PreviewStage';
import { SaveProjectModal } from './components/SaveProjectModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SourceHub } from './components/SourceHub';
import { TimelineEditor, TransitionSlotSelection } from './components/TimelineEditor';
import { ToastContainer } from './components/ToastContainer';
import { TopBar } from './components/TopBar';
import { probeVideoMetadata, RecorderOptions, useScreenRecorder } from './hooks/useScreenRecorder';
import { useMediaOverlays } from './hooks/useMediaOverlays';
import { useVideoExporter } from './hooks/useVideoExporter';
import { AdminLicensesModal } from './components/AdminLicensesModal';
import { isTauriRuntime, syncTauriAppLanguage } from './utils/tauriBridge';
import {
  activateLicenseKey,
  hydrateAndSyncLicense,
  LicenseActivationResult,
  readLicenseSync,
  StoredLicenseRecord,
} from './utils/license';
import { translations } from './i18n/translations';
import {
  AudioConfig,
  BackgroundConfig,
  CalloutKind,
  CalloutLayer,
  CursorConfig,
  CursorPoint,
  FrameConfig,
  InspectorTab,
  Language,
  MediaOverlayLayer,
  OverlayEffectSegment,
  SavedProjectSummary,
  ShortcutMap,
  StudioNotification,
  ThemeMode,
  VideoClipSegment,
  VideoSource,
  WhooshSoundType,
  ZoomSegment,
  ZoomTransitionConfig,
} from './types/studio';
import {
  deleteProjectFromDB,
  generateProjectThumbnail,
  getDeletedProjectIds,
  isProjectDeleted,
  listSavedProjects,
  loadProjectFromDB,
  markProjectDeleted,
  saveProjectToDB,
} from './utils/projectStorage';
import { playClickSoundEffect } from './utils/clickSound';
import {
  playWhooshSoundEffect,
  preloadCinematicWhoosh,
  preloadCustomWhoosh,
} from './utils/whooshSound';
import {
  applyClipTrimAndShiftEffects,
  buildEditedClipSpans,
  createCenteredTimeRange,
  createInitialClipSegments,
  deleteClipAndShiftEffects,
  editedTimeToSourceTime,
  getEditedDuration,
  getMediaOverlayTimeBounds,
  splitClipAtEditedTime,
  splitMediaOverlayAtTime,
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
  calloutLayers: CalloutLayer[];
  selectedCalloutId: string | null;
  mediaOverlays: MediaOverlayLayer[];
  selectedMediaOverlayId: string | null;
  frame: FrameConfig;
  background: BackgroundConfig;
  cursor: CursorConfig;
  audio: AudioConfig;
  cursorTrack: CursorPoint[] | undefined;
}
import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_BACKGROUND_CONFIG,
  DEFAULT_CURSOR_CONFIG,
  DEFAULT_FRAME_CONFIG,
  DEFAULT_SHORTCUTS,
  getAudioFadeMultiplier,
} from './utils/presets';
import {
  createSampleZoomSegments,
  SAMPLE_CURSOR_TRACK,
  SAMPLE_DURATION,
  SAMPLE_HEIGHT,
  SAMPLE_WIDTH,
} from './utils/sampleGenerator';

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    try {
      return window.localStorage.getItem('zoomix_studio_lang_v1') === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });
  const t = translations[lang];

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return window.localStorage.getItem('zoomix_studio_theme_v1') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // Sync HTML dir and lang attributes
  useEffect(() => {
    document.documentElement.lang = lang === 'ar' ? 'ar-u-nu-latn' : 'en';
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem('zoomix_studio_lang_v1', lang);
    } catch {
      // Ignore storage restrictions
    }
  }, [lang]);

  // Sync Soft Daylight / Dark Theme across DOM, localStorage, and theme-color meta
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#EFECE6' : '#07080D');
    }
    try {
      window.localStorage.setItem('zoomix_studio_theme_v1', theme);
    } catch {
      // Ignore storage restrictions
    }
  }, [theme]);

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
  const [selectedTransition, setSelectedTransition] = useState<TransitionSlotSelection | null>(null);
  const [zoomSegments, setZoomSegments] = useState<ZoomSegment[]>([]);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [overlaySegments, setOverlaySegments] = useState<OverlayEffectSegment[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [calloutLayers, setCalloutLayers] = useState<CalloutLayer[]>([]);
  const [selectedCalloutId, setSelectedCalloutId] = useState<string | null>(null);
  const [mediaOverlays, setMediaOverlays] = useState<MediaOverlayLayer[]>([]);
  const [selectedMediaOverlayId, setSelectedMediaOverlayId] = useState<string | null>(null);
  const [keyboardTarget, setKeyboardTarget] = useState<
    'clip' | 'zoom' | 'overlay' | 'media' | 'callout' | 'transition' | null
  >(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>('zoom');
  const [isPickingFocus, setIsPickingFocus] = useState(false);
  const [showDesktopCamPermModal, setShowDesktopCamPermModal] = useState(false);
  const desktopCamPermResolverRef = useRef<((allowed: boolean) => void) | null>(null);

  const [frame, setFrame] = useState<FrameConfig>(DEFAULT_FRAME_CONFIG);
  const [background, setBackground] = useState<BackgroundConfig>(DEFAULT_BACKGROUND_CONFIG);
  const [cursor, setCursor] = useState<CursorConfig>(DEFAULT_CURSOR_CONFIG);
  const [audioConfig, setAudioConfig] = useState<AudioConfig>(DEFAULT_AUDIO_CONFIG);
  const [bgImageElement, setBgImageElement] = useState<HTMLImageElement | null>(null);

  const [shortcuts, setShortcuts] = useState<ShortcutMap>(() => {
    try {
      const raw = window.localStorage.getItem('zoomix_studio_shortcuts_v1');
      if (raw) {
        return { ...DEFAULT_SHORTCUTS, ...(JSON.parse(raw) as Partial<ShortcutMap>) };
      }
    } catch {
      // Ignore storage read errors
    }
    return { ...DEFAULT_SHORTCUTS };
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('zoomix_studio_shortcuts_v1', JSON.stringify(shortcuts));
    } catch {
      // Ignore storage write errors
    }
  }, [shortcuts]);

  const mediaOverlayMgr = useMediaOverlays(mediaOverlays);

  // Modals & Notices
  const [showSourceModal, setShowSourceModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [license, setLicense] = useState<StoredLicenseRecord | null>(() => readLicenseSync());
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [showAdminLicensesModal, setShowAdminLicensesModal] = useState(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('admin');
      return p === '1' || p === 'licenses';
    } catch {
      return false;
    }
  });
  const [lockedFeatureName, setLockedFeatureName] = useState<string | null>(null);
  const isPro = Boolean(license);
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeProjectName, setActiveProjectName] = useState<string>('');
  const [notifications, setNotifications] = useState<StudioNotification[]>([]);
  const notificationsRef = useRef<StudioNotification[]>([]);
  notificationsRef.current = notifications;
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  // Undo / Redo History
  const [pastHistory, setPastHistory] = useState<EditorSnapshot[]>([]);
  const [futureHistory, setFutureHistory] = useState<EditorSnapshot[]>([]);
  const lastHistoryPushRef = useRef<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const fullscreenToggleRef = useRef<(() => void) | null>(null);
  const rafPlaybackRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const pendingSeekTimeRef = useRef<number | null>(null);
  const seekStartedAtRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  isPlayingRef.current = isPlaying;
  const isScrubbingRef = useRef<boolean>(false);
  const activeClipIdxRef = useRef<number>(0);
  const lastManualSeekAtRef = useRef<number>(0);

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
  const deletedProjectIdsRef = useRef<Set<string>>(getDeletedProjectIds());
  const suppressAutoCreateRef = useRef<boolean>(false);
  const suppressedAutoSaveSourceUrlRef = useRef<string | null>(null);
  const refreshProjectsEpochRef = useRef<number>(0);

  const currentTimeRef = useRef<number>(0);
  currentTimeRef.current = currentTime;

  const latestEditorStateRef = useRef({
    source,
    currentTime,
    clipSegments,
    zoomSegments,
    overlaySegments,
    calloutLayers,
    mediaOverlays,
    frame,
    background,
    cursor,
    audio: audioConfig,
    bgImageElement,
    mediaOverlayDrawables: mediaOverlayMgr.drawables,
    activeProjectName,
  });
  latestEditorStateRef.current = {
    source,
    currentTime,
    clipSegments,
    zoomSegments,
    overlaySegments,
    calloutLayers,
    mediaOverlays,
    frame,
    background,
    cursor,
    audio: audioConfig,
    bgImageElement,
    mediaOverlayDrawables: mediaOverlayMgr.drawables,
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
      calloutLayers,
      selectedCalloutId,
      mediaOverlays,
      selectedMediaOverlayId,
      frame,
      background,
      cursor,
      audio: audioConfig,
      cursorTrack: source?.cursorTrack,
    };
  }, [
    clipSegments,
    selectedClipId,
    zoomSegments,
    selectedSegmentId,
    overlaySegments,
    selectedOverlayId,
    calloutLayers,
    selectedCalloutId,
    mediaOverlays,
    selectedMediaOverlayId,
    frame,
    background,
    cursor,
    audioConfig,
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
    setCalloutLayers(snap.calloutLayers);
    setSelectedCalloutId(snap.selectedCalloutId);
    setMediaOverlays(snap.mediaOverlays);
    setSelectedMediaOverlayId(snap.selectedMediaOverlayId);
    setFrame(snap.frame);
    setBackground(snap.background);
    setCursor(snap.cursor);
    setAudioConfig(snap.audio);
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

  const dismissNotice = useCallback((id: string) => {
    const existingTimer = toastTimersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      toastTimersRef.current.delete(id);
    }
    notificationsRef.current = notificationsRef.current.filter((n) => n.id !== id);
    setNotifications(notificationsRef.current);
  }, []);

  const pushNotice = useCallback(
    (tone: StudioNotification['tone'], message: string) => {
      const normalized = message.trim();
      if (!normalized) return;

      const existing = notificationsRef.current.find(
        (n) => n.tone === tone && n.message === normalized
      );

      if (existing) {
        const prevTimer = toastTimersRef.current.get(existing.id);
        if (prevTimer !== undefined) {
          window.clearTimeout(prevTimer);
        }
        const refreshedTimer = window.setTimeout(() => {
          dismissNotice(existing.id);
        }, 4000);
        toastTimersRef.current.set(existing.id, refreshedTimer);
        return;
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const current = notificationsRef.current;
      const evicted = current.length >= 3 ? current.slice(0, current.length - 2) : [];
      evicted.forEach((item) => {
        const oldTimer = toastTimersRef.current.get(item.id);
        if (oldTimer !== undefined) {
          window.clearTimeout(oldTimer);
          toastTimersRef.current.delete(item.id);
        }
      });

      const nextList = [...current.slice(-2), { id, tone, message: normalized }];
      notificationsRef.current = nextList;
      setNotifications(nextList);

      const timerId = window.setTimeout(() => {
        dismissNotice(id);
      }, 4000);
      toastTimersRef.current.set(id, timerId);
    },
    [dismissNotice]
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const refreshSavedProjects = useCallback(async () => {
    const epoch = ++refreshProjectsEpochRef.current;
    try {
      const items = await listSavedProjects();
      if (epoch !== refreshProjectsEpochRef.current) return;
      setSavedProjects(
        items.filter(
          (item) => !deletedProjectIdsRef.current.has(item.id) && !isProjectDeleted(item.id)
        )
      );
    } catch {
      // Ignore IndexedDB unavailability in restricted private contexts
    }
  }, []);

  useEffect(() => {
    refreshSavedProjects();
  }, [refreshSavedProjects]);

  useEffect(() => {
    let mounted = true;
    hydrateAndSyncLicense()
      .then((synced) => {
        if (mounted) {
          setLicense(synced);
        }
      })
      .catch(() => {
        // Keep current local hardware-matched state if verification threw unexpectedly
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
    async (rawKey: string): Promise<LicenseActivationResult> => {
      const res = await activateLicenseKey(rawKey);
      if (res.valid && res.record) {
        setLicense(res.record);
        pushNotice('success', t.licenseSuccessTitle);
      }
      return res;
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

      if (opts.reason === 'manual') {
        suppressAutoCreateRef.current = false;
        suppressedAutoSaveSourceUrlRef.current = null;
      }

      if (
        opts.reason === 'auto' &&
        !opts.asNewCopy &&
        (suppressAutoCreateRef.current ||
          (suppressedAutoSaveSourceUrlRef.current &&
            suppressedAutoSaveSourceUrlRef.current === snap.source.url))
      ) {
        return saveQueueRef.current.catch(() => null);
      }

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

      if (deletedProjectIdsRef.current.has(preAssignedId) || isProjectDeleted(preAssignedId)) {
        return saveQueueRef.current.catch(() => null);
      }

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
        clipSegments: snap.clipSegments,
        zoomSegments: snap.zoomSegments,
        overlaySegments: snap.overlaySegments,
        calloutLayers: snap.calloutLayers,
        background: snap.background,
        frame: snap.frame,
        cursor: snap.cursor,
        bgImageElement: snap.bgImageElement,
        mediaOverlays: snap.mediaOverlays,
        mediaOverlayDrawables: snap.mediaOverlayDrawables,
      });

      const task = saveQueueRef.current
        .catch(() => null)
        .then(async () => {
          if (!snap.source) return null;
          if (deletedProjectIdsRef.current.has(preAssignedId) || isProjectDeleted(preAssignedId)) {
            return null;
          }
          if (
            opts.reason === 'auto' &&
            !opts.asNewCopy &&
            (suppressAutoCreateRef.current ||
              (suppressedAutoSaveSourceUrlRef.current &&
                suppressedAutoSaveSourceUrlRef.current === snap.source.url))
          ) {
            return null;
          }

          const saved = await saveProjectToDB({
            existingId: preAssignedId,
            name: resolvedName,
            source: snap.source,
            clipSegments: snap.clipSegments,
            zoomSegments: snap.zoomSegments,
            overlaySegments: snap.overlaySegments,
            calloutLayers: snap.calloutLayers,
            mediaOverlays: snap.mediaOverlays,
            frame: snap.frame,
            background: snap.background,
            cursor: snap.cursor,
            audio: snap.audio,
            thumbnailDataUrl: thumb,
            skipVideoBlob,
            skipBgBlob,
          });

          const isStillActiveSource =
            latestEditorStateRef.current.source?.url === snap.source.url;

          if (isStillActiveSource && !deletedProjectIdsRef.current.has(saved.id)) {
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

    const isSuppressedSource = Boolean(
      suppressAutoCreateRef.current ||
        (suppressedAutoSaveSourceUrlRef.current &&
          suppressedAutoSaveSourceUrlRef.current === snap.source.url)
    );

    const needsSave =
      !isSuppressedSource &&
      (hasDirtyChangesRef.current ||
        (!activeProjectIdRef.current && snap.source.origin !== 'sample'));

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
      if (suppressedAutoSaveSourceUrlRef.current !== source.url) {
        suppressAutoCreateRef.current = false;
        suppressedAutoSaveSourceUrlRef.current = null;
      }
      if (
        (source.origin === 'recorded' || source.origin === 'uploaded') &&
        !activeProjectIdRef.current &&
        !suppressAutoCreateRef.current &&
        suppressedAutoSaveSourceUrlRef.current !== source.url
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

    if (
      suppressAutoCreateRef.current ||
      (suppressedAutoSaveSourceUrlRef.current &&
        suppressedAutoSaveSourceUrlRef.current === source.url)
    ) {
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
    calloutLayers,
    mediaOverlays,
    frame,
    background,
    cursor,
    audioConfig,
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
    (
      nextSource: VideoSource,
      initialZooms: ZoomSegment[] = [],
      nextMediaOverlays?: MediaOverlayLayer[]
    ) => {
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
      suppressAutoCreateRef.current = false;
      suppressedAutoSaveSourceUrlRef.current = null;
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
      setSelectedTransition(null);
      setZoomSegments(initialZooms);
      setSelectedSegmentId(initialZooms[0]?.id || null);
      setOverlaySegments([]);
      setSelectedOverlayId(null);
      setCalloutLayers([]);
      setSelectedCalloutId(null);
      setAudioConfig((prev) => {
        if (prev.bgmUrl && prev.bgmUrl.startsWith('blob:')) {
          URL.revokeObjectURL(prev.bgmUrl);
        }
        return DEFAULT_AUDIO_CONFIG;
      });
      if (nextMediaOverlays !== undefined) {
        setMediaOverlays(nextMediaOverlays);
        setSelectedMediaOverlayId(nextMediaOverlays[0]?.id || null);
      } else {
        setMediaOverlays([]);
        setSelectedMediaOverlayId(null);
      }
      setActiveProjectId(null);
      setActiveProjectName(nextSource.name.replace(/\.[^/.]+$/, ''));
      setPastHistory([]);
      setFutureHistory([]);
      setShowSourceModal(false);
      setIsPickingFocus(false);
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
        suppressAutoCreateRef.current = false;
        suppressedAutoSaveSourceUrlRef.current = null;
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
        setAudioConfig((prev) => {
          if (prev.bgmUrl && prev.bgmUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prev.bgmUrl);
          }
          return {
            ...DEFAULT_AUDIO_CONFIG,
            ...(loaded.summary.audio || {}),
            bgmUrl: loaded.bgmUrl,
          };
        });
        const loadedClips =
          loaded.summary.clipSegments && loaded.summary.clipSegments.length > 0
            ? loaded.summary.clipSegments
            : createInitialClipSegments(loaded.source.duration);
        const loadedOverlays = loaded.summary.overlaySegments || [];
        const loadedCallouts = loaded.summary.calloutLayers || [];
        const loadedMediaOverlays = loaded.mediaOverlays || [];
        setClipSegments(loadedClips);
        setSelectedClipId(loadedClips[0]?.id || null);
        setSelectedTransition(null);
        setZoomSegments(loaded.summary.zoomSegments);
        setSelectedSegmentId(loaded.summary.zoomSegments[0]?.id || null);
        setOverlaySegments(loadedOverlays);
        setSelectedOverlayId(loadedOverlays[0]?.id || null);
        setCalloutLayers(loadedCallouts);
        setSelectedCalloutId(null);
        setMediaOverlays(loadedMediaOverlays);
        setSelectedMediaOverlayId(loadedMediaOverlays[0]?.id || null);
        setActiveProjectId(loaded.summary.id);
        setActiveProjectName(loaded.summary.name);
        setPastHistory([]);
        setFutureHistory([]);
        setShowSourceModal(false);
        setIsPickingFocus(false);
      } catch {
        pushNotice('error', t.projectLoadError);
      }
    },
    [flushPendingProjectSave, pushNotice, t.projectLoadError]
  );

  const handleDeleteSavedProject = useCallback(
    async (id: string) => {
      deletedProjectIdsRef.current.add(id);
      markProjectDeleted(id);

      if (activeProjectId === id || activeProjectIdRef.current === id) {
        if (autoSaveTimerRef.current !== null) {
          window.clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        editEpochRef.current += 1;
        activeProjectIdRef.current = null;
        savedMediaSignatureRef.current = null;
        hasDirtyChangesRef.current = false;
        hasUserEditedProjectRef.current = false;
        suppressAutoCreateRef.current = true;
        suppressedAutoSaveSourceUrlRef.current = latestEditorStateRef.current.source?.url || null;
        setActiveProjectId(null);
      }

      setSavedProjects((prev) => prev.filter((proj) => proj.id !== id));

      try {
        const deleteTask = saveQueueRef.current
          .catch(() => null)
          .then(async () => {
            await deleteProjectFromDB(id);
            return null;
          });
        saveQueueRef.current = deleteTask;
        await deleteTask;
        await refreshSavedProjects();
      } catch {
        await refreshSavedProjects();
      }
    },
    [activeProjectId, refreshSavedProjects]
  );

  // Screen Recorder Hook
  const recorder = useScreenRecorder({
    onComplete: (recordedSource, recordedWebcam) => {
      const currentLayers = latestEditorStateRef.current.mediaOverlays;
      const convertedOverlays: MediaOverlayLayer[] = [];

      for (const layer of currentLayers) {
        if (layer.kind === 'webcam' && !layer.url) {
          if (layer.visible && recordedWebcam) {
            convertedOverlays.push({
              ...layer,
              url: recordedWebcam.url,
              rectAspect: Number(
                (recordedWebcam.height / Math.max(1, recordedWebcam.width)).toFixed(3)
              ),
              muted: true,
              loop: false,
            });
          }
        } else {
          convertedOverlays.push(layer);
        }
      }

      if (mediaOverlayMgr.webcamStatus === 'active') {
        mediaOverlayMgr.stopWebcam();
      }
      handleLoadNewSource(recordedSource, [], convertedOverlays);
    },
    onNotice: (tone, msgKey) => {
      pushNotice(tone, translations[lang][msgKey]);
    },
  });

  useEffect(() => {
    if (recorder.isRecording) {
      recorder.updateLiveCursorConfig(cursor);
    }
  }, [recorder.isRecording, recorder.updateLiveCursorConfig, cursor]);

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

  // Keep Tauri WebView2 locale synchronized with UI language (auto-relaunch when idle in release builds)
  const sourcePresenceRef = useRef(false);
  sourcePresenceRef.current = Boolean(source);
  const recorderBusyRef = useRef(false);
  recorderBusyRef.current = Boolean(recorder.isRecording || recorder.countdown !== null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    const isIdle = !sourcePresenceRef.current && !recorderBusyRef.current;
    let canAttemptRelaunch = isIdle;
    const guardKey = 'zoomix_lang_relaunch_guard_v1';

    if (canAttemptRelaunch) {
      try {
        const rawGuard = window.localStorage.getItem(guardKey);
        if (rawGuard) {
          const [prevLang, prevTsRaw] = rawGuard.split(':');
          const prevTs = Number(prevTsRaw);
          if (prevLang === lang && Number.isFinite(prevTs) && Date.now() - prevTs < 5000) {
            canAttemptRelaunch = false;
          }
        }
        if (canAttemptRelaunch) {
          window.localStorage.setItem(guardKey, `${lang}:${Date.now()}`);
        }
      } catch {
        // Ignore storage restrictions
      }
    }

    syncTauriAppLanguage(lang, canAttemptRelaunch).then((res) => {
      if (cancelled || !res) return;
      if (!res.restarting && canAttemptRelaunch) {
        try {
          window.localStorage.removeItem(guardKey);
        } catch {
          // Ignore storage restrictions
        }
      }
      if (res.needsRestart && !res.restarting) {
        pushNotice('info', translations[lang].langRestartRequiredNotice);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [lang, pushNotice]);

  // Video Exporter Hook
  const exporter = useVideoExporter();

  // Upload Video File Handler
  const handleUploadFile = useCallback(
    async (file: File) => {
      const url = URL.createObjectURL(file);
      try {
        const meta = await probeVideoMetadata(url, 5);
        if (!isPro && meta.duration > 60.5) {
          URL.revokeObjectURL(url);
          pushNotice('warning', t.importDurationLimitNotice);
          openLicenseModal(t.uploadDurationProFeature);
          return;
        }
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
    [
      handleLoadNewSource,
      isPro,
      openLicenseModal,
      pushNotice,
      t.fileDecodeError,
      t.importDurationLimitNotice,
      t.uploadDurationProFeature,
    ]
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
    video.muted = isMuted || (Boolean(audioConfig.bgmUrl) && audioConfig.bgmReplaceOriginal);
    video.load();
  }, [source]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Sync background music <audio> source
  useEffect(() => {
    const bgm = bgmAudioRef.current;
    if (!bgm) return;
    if (!audioConfig.bgmUrl) {
      bgm.pause();
      bgm.removeAttribute('src');
      bgm.load();
      return;
    }
    bgm.src = audioConfig.bgmUrl;
    bgm.loop = audioConfig.bgmLoop;
    bgm.playbackRate = playbackRate;
    bgm.load();
  }, [audioConfig.bgmUrl]);

  const { syncVideoOverlays } = mediaOverlayMgr;
  useEffect(() => {
    if (!source) return;
    syncVideoOverlays(currentTime, isPlaying, playbackRate);
  }, [source, currentTime, isPlaying, playbackRate, syncVideoOverlays]);

  const editedDuration = source ? getEditedDuration(clipSegments, source.duration) : 1;

  // Live audio envelope (volume + fade in/out + BGM replace/mix)
  useEffect(() => {
    if (!source) return;
    const env = getAudioFadeMultiplier(
      currentTime,
      editedDuration,
      audioConfig.fadeInDuration,
      audioConfig.fadeOutDuration
    );
    if (videoRef.current) {
      videoRef.current.muted =
        isMuted || (Boolean(audioConfig.bgmUrl) && audioConfig.bgmReplaceOriginal);
      videoRef.current.volume = Math.max(
        0,
        Math.min(1, audioConfig.sourceVolume * env)
      );
    }
    const bgm = bgmAudioRef.current;
    if (bgm && audioConfig.bgmUrl) {
      bgm.loop = audioConfig.bgmLoop;
      bgm.playbackRate = playbackRate;
      bgm.muted = isMuted;
      bgm.volume = Math.max(0, Math.min(1, audioConfig.bgmVolume * env));
    }
  }, [source, currentTime, editedDuration, isMuted, playbackRate, audioConfig]);

  // Sync BGM playback & seek position with studio transport
  useEffect(() => {
    const bgm = bgmAudioRef.current;
    if (!bgm || !audioConfig.bgmUrl || !source) return;
    if (isPlaying) {
      const dur = Number.isFinite(bgm.duration) && bgm.duration > 0 ? bgm.duration : 0;
      const targetTime =
        dur > 0
          ? audioConfig.bgmLoop
            ? currentTimeRef.current % dur
            : Math.min(dur, currentTimeRef.current)
          : currentTimeRef.current;
      if (Math.abs(bgm.currentTime - targetTime) > 0.25) {
        try {
          bgm.currentTime = targetTime;
        } catch {
          // Ignore seek before metadata loaded
        }
      }
      bgm.play().catch(() => {});
    } else if (!bgm.paused) {
      bgm.pause();
    }
  }, [isPlaying, audioConfig.bgmUrl, audioConfig.bgmLoop, source]);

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
    activeClipIdxRef.current = startMap.span.index;

    lastFrameTimeRef.current = performance.now();

    if (source.origin !== 'sample' && videoRef.current && !isScrubbingRef.current) {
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

      if (isScrubbingRef.current) {
        rafPlaybackRef.current = requestAnimationFrame(tick);
        return;
      }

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
        const activeIdx = Math.max(0, Math.min(spans.length - 1, activeClipIdxRef.current));
        const activeSpan = spans[activeIdx];
        const waitingForManualSeek = now - lastManualSeekAtRef.current < 120;
        if (!video.seeking && !waitingForManualSeek) {
          const vt = video.currentTime;
          if (vt >= activeSpan.clip.sourceEnd - 0.03) {
            if (activeIdx < spans.length - 1) {
              const nextIdx = activeIdx + 1;
              activeClipIdxRef.current = nextIdx;
              const nextSpan = spans[nextIdx];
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
    if (zoomSegments.some((seg) => seg.whooshSound === 'cinematic')) {
      void preloadCinematicWhoosh();
    }
    const customUrls = new Set(
      zoomSegments
        .map((seg) => (seg.whooshSound === 'custom' ? seg.whooshCustomUrl : null))
        .filter((u): u is string => Boolean(u))
    );
    customUrls.forEach((url) => {
      void preloadCustomWhoosh(url);
    });
  }, [zoomSegments]);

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

    if (isMuted || isScrubbingRef.current) return;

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
            customUrl: seg.whooshCustomUrl,
            direction: 'in',
            durationSec: effectiveDuration,
            volume: vol,
          });
        }
        if (outStart > prevT && outStart <= currentTime) {
          playWhooshSoundEffect({
            type: seg.whooshSound,
            customUrl: seg.whooshCustomUrl,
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
      currentTimeRef.current = clampedEdited;
      lastManualSeekAtRef.current = performance.now();
      setCurrentTime(clampedEdited);

      const mapped = editedTimeToSourceTime(
        clampedEdited,
        clipSegments,
        source.duration
      );
      activeClipIdxRef.current = mapped.span.index;
      const mappedSourceTime = mapped.sourceTime;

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

      const bgm = bgmAudioRef.current;
      if (bgm && audioConfig.bgmUrl) {
        const bgmDur = Number.isFinite(bgm.duration) && bgm.duration > 0 ? bgm.duration : 0;
        const targetBgmTime =
          bgmDur > 0
            ? audioConfig.bgmLoop
              ? clampedEdited % bgmDur
              : Math.min(bgmDur, clampedEdited)
            : clampedEdited;
        try {
          bgm.currentTime = targetBgmTime;
        } catch {
          // Ignore seek before metadata ready
        }
      }
    },
    [source, clipSegments, audioConfig.bgmUrl, audioConfig.bgmLoop]
  );

  const handleScrubStart = useCallback(() => {
    isScrubbingRef.current = true;
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    if (bgmAudioRef.current && !bgmAudioRef.current.paused) {
      bgmAudioRef.current.pause();
    }
  }, []);

  const handleScrubEnd = useCallback(() => {
    isScrubbingRef.current = false;
    lastFrameTimeRef.current = performance.now();
    if (!source || !isPlayingRef.current) return;

    const totalDur = getEditedDuration(clipSegments, source.duration);
    const clampedEdited = Math.max(0, Math.min(totalDur, currentTimeRef.current));
    const mapped = editedTimeToSourceTime(clampedEdited, clipSegments, source.duration);
    activeClipIdxRef.current = mapped.span.index;

    if (clampedEdited >= totalDur - 0.03) {
      setCurrentTime(totalDur);
      setIsPlaying(false);
      return;
    }

    if (source.origin !== 'sample' && videoRef.current) {
      const video = videoRef.current;
      const targetSrcTime = pendingSeekTimeRef.current ?? mapped.sourceTime;
      if (!video.seeking && Math.abs(video.currentTime - targetSrcTime) > 0.04) {
        video.currentTime = targetSrcTime;
      }
      video.play().catch(() => {});
    }

    const bgm = bgmAudioRef.current;
    if (bgm && audioConfig.bgmUrl) {
      const bgmDur = Number.isFinite(bgm.duration) && bgm.duration > 0 ? bgm.duration : 0;
      const targetBgmTime =
        bgmDur > 0
          ? audioConfig.bgmLoop
            ? clampedEdited % bgmDur
            : Math.min(bgmDur, clampedEdited)
          : clampedEdited;
      try {
        if (Math.abs(bgm.currentTime - targetBgmTime) > 0.15) {
          bgm.currentTime = targetBgmTime;
        }
      } catch {
        // Ignore seek before metadata ready
      }
      bgm.play().catch(() => {});
    }
  }, [source, clipSegments, audioConfig.bgmUrl, audioConfig.bgmLoop]);

  const handleTogglePlay = useCallback(() => {
    if (!source) return;
    if (!isPlaying && currentTime >= editedDuration - 0.05) {
      handleSeek(0);
    }
    setIsPlaying((p) => !p);
  }, [source, isPlaying, currentTime, editedDuration, handleSeek]);

  const handleClearStageSelection = useCallback(() => {
    setSelectedSegmentId(null);
    setSelectedOverlayId(null);
    setSelectedCalloutId(null);
    setSelectedMediaOverlayId(null);
    setSelectedTransition(null);
    setIsPickingFocus(false);
    setKeyboardTarget(null);
  }, []);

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

  const findAdjacentDuplicateRange = (
    startTime: number,
    endTime: number,
    totalDuration: number
  ): { startTime: number; endTime: number } | null => {
    const len = Math.max(0.4, endTime - startTime);
    const gap = 0.15;
    const minLen = 0.4;

    if (endTime + gap + len <= totalDuration + 0.001) {
      const s = endTime + gap;
      return { startTime: Number(s.toFixed(2)), endTime: Number(Math.min(totalDuration, s + len).toFixed(2)) };
    }
    if (startTime - gap - len >= -0.001) {
      const e = startTime - gap;
      return { startTime: Number(Math.max(0, e - len).toFixed(2)), endTime: Number(e.toFixed(2)) };
    }
    if (totalDuration - (endTime + gap) >= minLen) {
      return { startTime: Number((endTime + gap).toFixed(2)), endTime: Number(totalDuration.toFixed(2)) };
    }
    if (startTime - gap >= minLen) {
      return { startTime: 0, endTime: Number((startTime - gap).toFixed(2)) };
    }
    if (totalDuration - endTime >= minLen) {
      return { startTime: Number(endTime.toFixed(2)), endTime: Number(totalDuration.toFixed(2)) };
    }
    if (startTime >= minLen) {
      return { startTime: 0, endTime: Number(startTime.toFixed(2)) };
    }
    if (totalDuration >= minLen) {
      const clampedLen = Math.min(len, totalDuration);
      const fallbackStart = Math.max(0, Math.min(totalDuration - clampedLen, startTime + 0.3));
      return {
        startTime: Number(fallbackStart.toFixed(2)),
        endTime: Number(Math.min(totalDuration, fallbackStart + clampedLen).toFixed(2)),
      };
    }
    return null;
  };

  const handleDuplicateSegment = useCallback(
    (id: string) => {
      if (!source) return;
      const target = zoomSegments.find((s) => s.id === id);
      if (!target) return;
      const placement = findAdjacentDuplicateRange(target.startTime, target.endTime, editedDuration);
      if (!placement) return;

      recordUndoCheckpoint();
      const copy: ZoomSegment = {
        ...target,
        id: `zoom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        startTime: placement.startTime,
        endTime: placement.endTime,
      };
      setZoomSegments((prev) => [...prev, copy]);
      setSelectedSegmentId(copy.id);
      setSelectedOverlayId(null);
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
      const placement = findAdjacentDuplicateRange(target.startTime, target.endTime, editedDuration);
      if (!placement) return;

      recordUndoCheckpoint();
      const copy: OverlayEffectSegment = {
        ...target,
        id: `${target.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        startTime: placement.startTime,
        endTime: placement.endTime,
      };
      setOverlaySegments((prev) => [...prev, copy]);
      setSelectedOverlayId(copy.id);
      setSelectedSegmentId(null);
      setSelectedCalloutId(null);
      setSelectedTransition(null);
      setKeyboardTarget('overlay');
    },
    [source, editedDuration, overlaySegments, recordUndoCheckpoint]
  );

  // Callout Layers CRUD (Text / Arrow / Highlight Box)
  const handleAddCalloutAtPlayhead = useCallback(
    (kind: CalloutKind) => {
      if (!source) return;
      recordUndoCheckpoint();
      const { startTime, endTime } = createCenteredTimeRange(
        currentTime,
        editedDuration,
        Math.min(3.0, editedDuration * 0.45),
        0.8
      );

      const newLayer: CalloutLayer =
        kind === 'text'
          ? {
              id: `callout-text-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              kind: 'text',
              startTime,
              endTime,
              transitionDuration: 0.25,
              x: 0.5,
              y: 0.24,
              width: 0.28,
              height: 0.1,
              text: lang === 'ar' ? 'نقطة مهمة هنا' : 'Key Step Here',
              fontSize: 34,
              color: '#FFFFFF',
              bgColor: '#4F6EF7',
              bgOpacity: 0.92,
              borderRadius: 16,
            }
          : kind === 'arrow'
          ? {
              id: `callout-arrow-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              kind: 'arrow',
              startTime,
              endTime,
              transitionDuration: 0.22,
              x: 0.34,
              y: 0.32,
              targetX: 0.54,
              targetY: 0.52,
              width: 0.2,
              height: 0.2,
              text: '',
              fontSize: 26,
              color: '#F43F5E',
              bgColor: '#0F172A',
              bgOpacity: 0.9,
              strokeWidth: 7,
              borderRadius: 12,
            }
          : {
              id: `callout-box-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              kind: 'box',
              startTime,
              endTime,
              transitionDuration: 0.22,
              x: 0.5,
              y: 0.5,
              width: 0.32,
              height: 0.22,
              text: '',
              fontSize: 26,
              color: '#F59E0B',
              bgColor: '#F59E0B',
              bgOpacity: 0.16,
              strokeWidth: 5,
              borderRadius: 16,
            };

      setCalloutLayers((prev) => [...prev, newLayer]);
      setSelectedCalloutId(newLayer.id);
      setSelectedOverlayId(null);
      setSelectedSegmentId(null);
      setSelectedMediaOverlayId(null);
      setSelectedTransition(null);
      setKeyboardTarget('callout');
      setIsPickingFocus(false);
      setActiveTab('effects');
    },
    [source, currentTime, editedDuration, lang, recordUndoCheckpoint]
  );

  const handleUpdateCallout = useCallback(
    (id: string, patch: Partial<CalloutLayer>) => {
      recordUndoCheckpoint(450);
      setCalloutLayers((prev) =>
        prev.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer))
      );
    },
    [recordUndoCheckpoint]
  );

  const handleDeleteCallout = useCallback(
    (id: string) => {
      recordUndoCheckpoint();
      setCalloutLayers((prev) => prev.filter((l) => l.id !== id));
      if (selectedCalloutId === id) {
        setSelectedCalloutId(null);
        setKeyboardTarget((curr) => (curr === 'callout' ? null : curr));
      }
    },
    [selectedCalloutId, recordUndoCheckpoint]
  );

  const handleDuplicateCallout = useCallback(
    (id: string) => {
      if (!source) return;
      const target = calloutLayers.find((l) => l.id === id);
      if (!target) return;
      const placement = findAdjacentDuplicateRange(target.startTime, target.endTime, editedDuration);
      if (!placement) return;

      recordUndoCheckpoint();
      const copy: CalloutLayer = {
        ...target,
        id: `callout-${target.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        startTime: placement.startTime,
        endTime: placement.endTime,
      };
      setCalloutLayers((prev) => [...prev, copy]);
      setSelectedCalloutId(copy.id);
      setSelectedOverlayId(null);
      setSelectedSegmentId(null);
      setSelectedMediaOverlayId(null);
      setKeyboardTarget('callout');
    },
    [source, editedDuration, calloutLayers, recordUndoCheckpoint]
  );

  // Audio Controls & BGM
  const handleUpdateAudio = useCallback(
    (patch: Partial<AudioConfig>) => {
      recordUndoCheckpoint(450);
      setAudioConfig((prev) => ({ ...prev, ...patch }));
    },
    [recordUndoCheckpoint]
  );

  const handleUploadBgm = useCallback(
    (file: File) => {
      recordUndoCheckpoint();
      const url = URL.createObjectURL(file);
      setAudioConfig((prev) => {
        if (prev.bgmUrl && prev.bgmUrl.startsWith('blob:')) {
          URL.revokeObjectURL(prev.bgmUrl);
        }
        return {
          ...prev,
          bgmUrl: url,
          bgmName: file.name,
        };
      });
      setActiveTab('audio');
    },
    [recordUndoCheckpoint]
  );

  const handleRemoveBgm = useCallback(() => {
    recordUndoCheckpoint();
    setAudioConfig((prev) => {
      if (prev.bgmUrl && prev.bgmUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prev.bgmUrl);
      }
      return {
        ...prev,
        bgmUrl: null,
        bgmName: null,
        bgmReplaceOriginal: false,
      };
    });
  }, [recordUndoCheckpoint]);

  // Zoomix Cut & Edge Transition Update
  const handleUpdateClipTransition = useCallback(
    (clipId: string, edge: 'in' | 'out', config: ZoomTransitionConfig) => {
      recordUndoCheckpoint(450);
      setClipSegments((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c;
          return edge === 'out'
            ? { ...c, transitionOut: config }
            : { ...c, transitionIn: config };
        })
      );
    },
    [recordUndoCheckpoint]
  );

  const handleClearClipTransition = useCallback(
    (clipId: string, edge: 'in' | 'out') => {
      recordUndoCheckpoint();
      setClipSegments((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c;
          return edge === 'out'
            ? {
                ...c,
                transitionOut: {
                  type: 'none',
                  duration: c.transitionOut?.duration || 0.55,
                },
              }
            : {
                ...c,
                transitionIn: {
                  type: 'none',
                  duration: c.transitionIn?.duration || 0.55,
                },
              };
        })
      );
    },
    [recordUndoCheckpoint]
  );

  const handleAddTransitionAtPlayhead = useCallback(() => {
    if (!source || clipSegments.length === 0) return;
    const spans = buildEditedClipSpans(clipSegments);
    if (spans.length === 0) return;

    const candidates: { time: number; slot: TransitionSlotSelection }[] = [
      { time: 0, slot: { clipId: spans[0].clip.id, edge: 'in' } },
      ...spans.slice(1).map((sp, idx) => ({
        time: sp.editedStart,
        slot: { clipId: sp.clip.id, edge: 'in' as const, seamIndex: idx + 1 },
      })),
      {
        time: editedDuration,
        slot: { clipId: spans[spans.length - 1].clip.id, edge: 'out' },
      },
    ];

    let best = candidates[0];
    let bestDist = Math.abs(currentTime - best.time);
    for (let i = 1; i < candidates.length; i++) {
      const dist = Math.abs(currentTime - candidates[i].time);
      if (dist < bestDist) {
        best = candidates[i];
        bestDist = dist;
      }
    }

    const targetClip = clipSegments.find((c) => c.id === best.slot.clipId);
    const existingCfg =
      best.slot.edge === 'out' ? targetClip?.transitionOut : targetClip?.transitionIn;

    if (!existingCfg || existingCfg.type === 'none') {
      handleUpdateClipTransition(best.slot.clipId, best.slot.edge, {
        type: best.slot.edge === 'out' ? 'zoom-out-reveal' : 'zoom-in-punch',
        duration: existingCfg?.duration || 0.55,
      });
    }

    setSelectedTransition(best.slot);
    setSelectedSegmentId(null);
    setSelectedOverlayId(null);
    setSelectedCalloutId(null);
    setSelectedMediaOverlayId(null);
    setKeyboardTarget('transition');
    setIsPickingFocus(false);
    setActiveTab('effects');
  }, [source, clipSegments, editedDuration, currentTime, handleUpdateClipTransition]);

  const ensureDesktopCameraPermission = useCallback(async (): Promise<boolean> => {
    if (!isTauriRuntime()) return true;
    try {
      if (window.localStorage.getItem('zoomix_desktop_cam_perm_v1') === 'granted') {
        return true;
      }
    } catch {
      // Ignore storage restrictions
    }
    return new Promise<boolean>((resolve) => {
      desktopCamPermResolverRef.current = resolve;
      setShowDesktopCamPermModal(true);
    });
  }, []);

  const resolveDesktopCameraPermission = useCallback((allowed: boolean) => {
    if (allowed) {
      try {
        window.localStorage.setItem('zoomix_desktop_cam_perm_v1', 'granted');
      } catch {
        // Ignore storage restrictions
      }
    }
    setShowDesktopCamPermModal(false);
    const resolver = desktopCamPermResolverRef.current;
    desktopCamPermResolverRef.current = null;
    resolver?.(allowed);
  }, []);

  // Media Overlay Layer CRUD (Webcam / Image / Video)
  const handleAddWebcamOverlay = useCallback(async () => {
    const allowed = await ensureDesktopCameraPermission();
    if (!allowed) return;
    const existingLive = mediaOverlays.find((l) => l.kind === 'webcam' && !l.url);
    await mediaOverlayMgr.startWebcam(existingLive?.deviceId);
    if (source) {
      recordUndoCheckpoint();
      setActiveTab('overlay');
      setKeyboardTarget('media');
    }
    if (existingLive) {
      setMediaOverlays((prev) =>
        prev.map((l) => (l.id === existingLive.id ? { ...l, visible: true } : l))
      );
      setSelectedMediaOverlayId(existingLive.id);
      return;
    }

    const newLayer: MediaOverlayLayer = {
      id: `media-cam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kind: 'webcam',
      name: t.mediaOverlayWebcamTag,
      url: null,
      visible: true,
      shape: 'circle',
      x: 0.86,
      y: 0.80,
      size: 0.24,
      rectAspect: 0.625,
      borderRadius: 20,
      borderWidth: 4,
      borderColor: '#FFFFFF',
      shadowIntensity: 0.55,
      opacity: 1,
      mirror: true,
      muted: true,
      loop: true,
      alwaysVisible: true,
    };
    setMediaOverlays((prev) => [...prev, newLayer]);
    setSelectedMediaOverlayId(newLayer.id);
  }, [
    ensureDesktopCameraPermission,
    mediaOverlays,
    mediaOverlayMgr,
    source,
    recordUndoCheckpoint,
    t.mediaOverlayWebcamTag,
  ]);

  const handleStopWebcamOverlay = useCallback(() => {
    mediaOverlayMgr.stopWebcam();
    setMediaOverlays((prev) =>
      prev.map((l) => (l.kind === 'webcam' && !l.url ? { ...l, visible: false } : l))
    );
  }, [mediaOverlayMgr]);

  const handleSwitchCamera = useCallback(
    async (deviceId: string) => {
      const allowed = await ensureDesktopCameraPermission();
      if (!allowed) return;
      await mediaOverlayMgr.startWebcam(deviceId);
      setMediaOverlays((prev) =>
        prev.map((l) => (l.kind === 'webcam' && !l.url ? { ...l, deviceId } : l))
      );
    },
    [ensureDesktopCameraPermission, mediaOverlayMgr]
  );

  const handleUploadMediaOverlayImage = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const aspect =
          img.naturalWidth > 0
            ? Math.max(0.32, Math.min(1.8, img.naturalHeight / img.naturalWidth))
            : 0.75;
        if (source) {
          recordUndoCheckpoint();
          setActiveTab('overlay');
          setKeyboardTarget('media');
        }
        const newLayer: MediaOverlayLayer = {
          id: `media-img-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          kind: 'image',
          name: file.name.replace(/\.[^/.]+$/, '') || t.mediaOverlayImageTag,
          url,
          visible: true,
          shape: 'rectangle',
          x: 0.86,
          y: 0.16,
          size: 0.18,
          rectAspect: Number(aspect.toFixed(3)),
          borderRadius: 16,
          borderWidth: 0,
          borderColor: '#FFFFFF',
          shadowIntensity: 0.35,
          opacity: 1,
          mirror: false,
          alwaysVisible: true,
        };
        setMediaOverlays((prev) => [...prev, newLayer]);
        setSelectedMediaOverlayId(newLayer.id);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
      };
      img.src = url;
    },
    [source, recordUndoCheckpoint, t.mediaOverlayImageTag]
  );

  const handleUploadMediaOverlayVideo = useCallback(
    async (file: File) => {
      const url = URL.createObjectURL(file);
      try {
        const meta = await probeVideoMetadata(url, 5);
        const aspect =
          meta.width > 0
            ? Math.max(0.32, Math.min(1.8, meta.height / meta.width))
            : 0.625;
        if (source) {
          recordUndoCheckpoint();
          setActiveTab('overlay');
          setKeyboardTarget('media');
        }
        const newLayer: MediaOverlayLayer = {
          id: `media-vid-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          kind: 'video',
          name: file.name.replace(/\.[^/.]+$/, '') || t.mediaOverlayVideoTag,
          url,
          visible: true,
          shape: 'rectangle',
          x: 0.85,
          y: 0.80,
          size: 0.26,
          rectAspect: Number(aspect.toFixed(3)),
          borderRadius: 18,
          borderWidth: 3,
          borderColor: '#FFFFFF',
          shadowIntensity: 0.55,
          opacity: 1,
          mirror: false,
          muted: true,
          loop: true,
          alwaysVisible: true,
        };
        setMediaOverlays((prev) => [...prev, newLayer]);
        setSelectedMediaOverlayId(newLayer.id);
      } catch {
        URL.revokeObjectURL(url);
        pushNotice('error', t.fileDecodeError);
      }
    },
    [source, recordUndoCheckpoint, pushNotice, t.mediaOverlayVideoTag, t.fileDecodeError]
  );

  const handleUpdateMediaOverlay = useCallback(
    (id: string, patch: Partial<MediaOverlayLayer>) => {
      if (source) recordUndoCheckpoint(450);
      setMediaOverlays((prev) =>
        prev.map((l) => (l.id === id ? { ...l, ...patch } : l))
      );
    },
    [source, recordUndoCheckpoint]
  );

  const handleDeleteMediaOverlay = useCallback(
    (id: string) => {
      if (source) recordUndoCheckpoint();
      setMediaOverlays((prev) => {
        const remaining = prev.filter((l) => l.id !== id);
        const hasAnyLiveWebcam = remaining.some((l) => l.kind === 'webcam' && !l.url);
        if (!hasAnyLiveWebcam && mediaOverlayMgr.webcamStatus === 'active') {
          mediaOverlayMgr.stopWebcam();
        }
        return remaining;
      });
      if (selectedMediaOverlayId === id) {
        setSelectedMediaOverlayId(null);
        setKeyboardTarget((curr) => (curr === 'media' ? null : curr));
      }
    },
    [source, recordUndoCheckpoint, selectedMediaOverlayId, mediaOverlayMgr]
  );

  const handleSplitMediaOverlay = useCallback(
    (id: string) => {
      if (!source) return;
      const target = mediaOverlays.find((l) => l.id === id);
      if (!target) return;
      const totalDur = getEditedDuration(clipSegments, source.duration);
      const splitPair = splitMediaOverlayAtTime(target, currentTime, totalDur);
      if (!splitPair) return;

      recordUndoCheckpoint();
      const [left, right] = splitPair;
      setMediaOverlays((prev) => prev.flatMap((l) => (l.id === id ? [left, right] : [l])));
      setSelectedMediaOverlayId(right.id);
      setSelectedSegmentId(null);
      setSelectedOverlayId(null);
      setKeyboardTarget('media');
      setIsPickingFocus(false);
      setActiveTab('overlay');
    },
    [source, mediaOverlays, clipSegments, currentTime, recordUndoCheckpoint]
  );

  const handleDuplicateMediaOverlay = useCallback(
    (id: string) => {
      if (!source) return;
      const target = mediaOverlays.find((l) => l.id === id);
      if (!target) return;
      const totalDur = getEditedDuration(clipSegments, source.duration);
      const bounds = getMediaOverlayTimeBounds(target, totalDur);
      const isFullLength = bounds.endTime - bounds.startTime >= totalDur - 0.15;
      const placement = !isFullLength
        ? findAdjacentDuplicateRange(bounds.startTime, bounds.endTime, totalDur)
        : null;

      recordUndoCheckpoint();
      const copy: MediaOverlayLayer = {
        ...target,
        id: `${target.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        alwaysVisible: placement ? false : target.alwaysVisible,
        startTime: placement ? placement.startTime : target.alwaysVisible === false ? bounds.startTime : undefined,
        endTime: placement ? placement.endTime : target.alwaysVisible === false ? bounds.endTime : undefined,
        x: placement ? target.x : Math.min(0.88, target.x + 0.04),
        y: placement ? target.y : Math.min(0.88, target.y + 0.04),
      };
      setMediaOverlays((prev) => [...prev, copy]);
      setSelectedMediaOverlayId(copy.id);
      setSelectedSegmentId(null);
      setSelectedOverlayId(null);
      setKeyboardTarget('media');
      setIsPickingFocus(false);
      setActiveTab('overlay');
    },
    [source, mediaOverlays, clipSegments, recordUndoCheckpoint]
  );

  // Clip Split / Trim / Delete
  const handleSplitAtPlayhead = useCallback(() => {
    if (!source) return;
    const prevSpans = buildEditedClipSpans(clipSegments);
    const prevLastId = prevSpans[prevSpans.length - 1]?.clip.id;
    const nextClips = splitClipAtEditedTime(clipSegments, currentTime);
    if (!nextClips) return;
    recordUndoCheckpoint();
    const spans = buildEditedClipSpans(nextClips);
    const rightSpan = spans.find((s) => s.editedStart >= currentTime - 0.05) || spans[spans.length - 1];
    const newLastId = spans[spans.length - 1]?.clip.id;
    setClipSegments(nextClips);
    setSelectedClipId(rightSpan?.clip.id || null);
    if (
      selectedTransition &&
      selectedTransition.edge === 'out' &&
      selectedTransition.clipId === prevLastId &&
      newLastId &&
      newLastId !== prevLastId
    ) {
      setSelectedTransition({ clipId: newLastId, edge: 'out' });
    }
    setKeyboardTarget('clip');
  }, [source, clipSegments, currentTime, recordUndoCheckpoint, selectedTransition]);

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
        overlaySegments,
        mediaOverlays,
        calloutLayers
      );
      if (!res) return;
      recordUndoCheckpoint(450);
      setClipSegments(res.clips);
      setZoomSegments(res.zoomSegments);
      setOverlaySegments(res.overlaySegments);
      setMediaOverlays(res.mediaOverlays);
      setCalloutLayers(res.calloutLayers);
      const nextDur = getEditedDuration(res.clips, source.duration);
      if (currentTime > nextDur) {
        handleSeek(nextDur);
      }
    },
    [
      source,
      clipSegments,
      zoomSegments,
      overlaySegments,
      mediaOverlays,
      calloutLayers,
      currentTime,
      recordUndoCheckpoint,
      handleSeek,
    ]
  );

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      if (!source) return;
      const res = deleteClipAndShiftEffects(
        clipSegments,
        clipId,
        zoomSegments,
        overlaySegments,
        mediaOverlays,
        calloutLayers
      );
      if (!res) return;
      recordUndoCheckpoint();
      setIsPlaying(false);
      setClipSegments(res.clips);
      setZoomSegments(res.zoomSegments);
      setOverlaySegments(res.overlaySegments);
      setMediaOverlays(res.mediaOverlays);
      setCalloutLayers(res.calloutLayers);
      setSelectedClipId(res.clips[0]?.id || null);
      setSelectedTransition(null);
      if (selectedSegmentId && !res.zoomSegments.some((z) => z.id === selectedSegmentId)) {
        setSelectedSegmentId(null);
      }
      if (selectedOverlayId && !res.overlaySegments.some((o) => o.id === selectedOverlayId)) {
        setSelectedOverlayId(null);
      }
      if (selectedCalloutId && !res.calloutLayers.some((c) => c.id === selectedCalloutId)) {
        setSelectedCalloutId(null);
      }
      if (selectedMediaOverlayId && !res.mediaOverlays.some((m) => m.id === selectedMediaOverlayId)) {
        setSelectedMediaOverlayId(null);
      }
      handleSeek(res.newPlayhead);
    },
    [
      source,
      clipSegments,
      zoomSegments,
      overlaySegments,
      mediaOverlays,
      calloutLayers,
      selectedSegmentId,
      selectedOverlayId,
      selectedCalloutId,
      selectedMediaOverlayId,
      recordUndoCheckpoint,
      handleSeek,
    ]
  );

  // Customizable Keyboard Shortcuts, Frame Stepping, Fullscreen & Undo/Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !source ||
        showExportModal ||
        showSourceModal ||
        showLicenseModal ||
        showSaveModal ||
        showShortcutsModal ||
        showDesktopCamPermModal
      ) {
        return;
      }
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
        if (keyboardTarget === 'transition' && selectedTransition) {
          e.preventDefault();
          handleClearClipTransition(selectedTransition.clipId, selectedTransition.edge);
          setSelectedTransition(null);
          setKeyboardTarget(null);
          return;
        }
        if (keyboardTarget === 'callout' && selectedCalloutId) {
          e.preventDefault();
          handleDeleteCallout(selectedCalloutId);
          return;
        }
        if (keyboardTarget === 'media' && selectedMediaOverlayId) {
          e.preventDefault();
          handleDeleteMediaOverlay(selectedMediaOverlayId);
          return;
        }
        if (keyboardTarget === 'clip' && selectedClipId && clipSegments.length > 1) {
          e.preventDefault();
          handleDeleteClip(selectedClipId);
          return;
        }
        if (selectedTransition) {
          e.preventDefault();
          handleClearClipTransition(selectedTransition.clipId, selectedTransition.edge);
          setSelectedTransition(null);
          setKeyboardTarget(null);
          return;
        }
        if (selectedCalloutId) {
          e.preventDefault();
          handleDeleteCallout(selectedCalloutId);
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
        if (selectedMediaOverlayId) {
          e.preventDefault();
          handleDeleteMediaOverlay(selectedMediaOverlayId);
          return;
        }
        if (selectedClipId && clipSegments.length > 1) {
          e.preventDefault();
          handleDeleteClip(selectedClipId);
          return;
        }
      }

      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if ((e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Escape') && isPickingFocus) {
        e.preventDefault();
        e.stopPropagation();
        if (target?.tagName === 'BUTTON') {
          target.blur();
        }
        setIsPickingFocus(false);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === shortcuts.playPause) {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === shortcuts.splitClip) {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.code === shortcuts.addZoom) {
        e.preventDefault();
        handleAddZoomAtPlayhead();
      } else if (e.code === shortcuts.prevFrame) {
        e.preventDefault();
        setIsPlaying(false);
        handleSeek(Math.max(0, currentTimeRef.current - 1 / 30));
      } else if (e.code === shortcuts.nextFrame) {
        e.preventDefault();
        setIsPlaying(false);
        handleSeek(Math.min(editedDuration, currentTimeRef.current + 1 / 30));
      } else if (e.code === shortcuts.toggleMute) {
        e.preventDefault();
        setIsMuted((m) => !m);
      } else if (e.code === shortcuts.toggleFullscreen) {
        e.preventDefault();
        fullscreenToggleRef.current?.();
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
    showShortcutsModal,
    showDesktopCamPermModal,
    isPickingFocus,
    keyboardTarget,
    shortcuts,
    editedDuration,
    selectedTransition,
    selectedCalloutId,
    selectedMediaOverlayId,
    selectedOverlayId,
    selectedSegmentId,
    selectedClipId,
    clipSegments.length,
    handleTogglePlay,
    handleSeek,
    handleSplitAtPlayhead,
    handleAddZoomAtPlayhead,
    handleUndo,
    handleRedo,
    handleClearClipTransition,
    handleDeleteCallout,
    handleDeleteMediaOverlay,
    handleDeleteOverlay,
    handleDeleteSegment,
    handleDeleteClip,
  ]);

  const handleResetStyle = useCallback(() => {
    recordUndoCheckpoint();
    setFrame(DEFAULT_FRAME_CONFIG);
    setBackground(DEFAULT_BACKGROUND_CONFIG);
    setCursor(DEFAULT_CURSOR_CONFIG);
    setBgImageElement(null);
  }, [recordUndoCheckpoint]);

  const selectedSegment = zoomSegments.find((s) => s.id === selectedSegmentId) || null;
  const selectedOverlay = overlaySegments.find((o) => o.id === selectedOverlayId) || null;
  const selectedCallout = calloutLayers.find((c) => c.id === selectedCalloutId) || null;
  const selectedMediaOverlay =
    mediaOverlays.find((m) => m.id === selectedMediaOverlayId) || null;

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#EFECE6] text-[#1A1C20] dark:bg-[#07080D] dark:text-[#F1F3F8] overflow-hidden transition-colors duration-150">
      {/* Hidden background music audio element */}
      <audio ref={bgmAudioRef} preload="auto" className="hidden" />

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
              return;
            }
          }
          lastManualSeekAtRef.current = 0;
        }}
      />

      <TopBar
        t={t}
        lang={lang}
        theme={theme}
        hasSource={Boolean(source)}
        isPro={isPro}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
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

      {/* Floating Compact Toast Notifications (anchored below the header logo) */}
      <ToastContainer
        notifications={notifications}
        closeLabel={t.closeBtn}
        onDismiss={dismissNotice}
      />

      {/* Main Studio Workspace */}
      {!source ? (
        <main className="flex-1 overflow-y-auto px-4 py-3 md:px-6 md:py-4">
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
            mediaOverlays={mediaOverlays}
            selectedMediaOverlayId={selectedMediaOverlayId}
            webcamStream={mediaOverlayMgr.webcamStream}
            webcamStatus={mediaOverlayMgr.webcamStatus}
            webcamError={mediaOverlayMgr.webcamError}
            cameraDevices={mediaOverlayMgr.cameraDevices}
            activeDeviceId={mediaOverlayMgr.activeDeviceId}
            onSelectMediaOverlay={setSelectedMediaOverlayId}
            onAddWebcamOverlay={handleAddWebcamOverlay}
            onStopWebcamOverlay={handleStopWebcamOverlay}
            onSwitchCamera={handleSwitchCamera}
            onUploadMediaOverlayImage={handleUploadMediaOverlayImage}
            onUploadMediaOverlayVideo={handleUploadMediaOverlayVideo}
            onUpdateMediaOverlay={handleUpdateMediaOverlay}
            onDeleteMediaOverlay={handleDeleteMediaOverlay}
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
              clipSegments={clipSegments}
              editedDuration={editedDuration}
              currentTime={currentTime}
              sourceTime={currentSourceTime}
              isPlaying={isPlaying}
              playbackRate={playbackRate}
              isMuted={isMuted}
              hasAnyAudio={Boolean(source.hasAudio || audioConfig.bgmUrl)}
              zoomSegments={zoomSegments}
              selectedSegment={selectedSegment}
              overlaySegments={overlaySegments}
              selectedOverlay={selectedOverlay}
              calloutLayers={calloutLayers}
              selectedCallout={selectedCallout}
              background={background}
              frame={frame}
              cursor={cursor}
              bgImageElement={bgImageElement}
              mediaOverlays={mediaOverlays}
              selectedMediaOverlayId={selectedMediaOverlayId}
              mediaOverlayDrawables={mediaOverlayMgr.drawables}
              hasLiveMediaOverlay={mediaOverlayMgr.hasLiveMediaOverlay}
              mediaVersion={mediaOverlayMgr.mediaVersion}
              isPickingFocus={isPickingFocus}
              videoFrameVersion={videoFrameVersion}
              videoRef={videoRef}
              fullscreenToggleRef={fullscreenToggleRef}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onScrubStart={handleScrubStart}
              onScrubEnd={handleScrubEnd}
              onChangePlaybackRate={setPlaybackRate}
              onToggleMute={() => setIsMuted((m) => !m)}
              onTogglePickFocus={() => {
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
              onSelectOverlay={(id) => {
                setSelectedOverlayId(id);
                if (id) {
                  setSelectedSegmentId(null);
                  setSelectedCalloutId(null);
                  setSelectedMediaOverlayId(null);
                  setSelectedTransition(null);
                  setKeyboardTarget('overlay');
                  setIsPickingFocus(false);
                  setActiveTab('effects');
                }
              }}
              onUpdateOverlay={handleUpdateOverlay}
              onDeleteOverlay={handleDeleteOverlay}
              onSelectCallout={(id) => {
                setSelectedCalloutId(id);
                if (id) {
                  setSelectedSegmentId(null);
                  setSelectedOverlayId(null);
                  setSelectedMediaOverlayId(null);
                  setSelectedTransition(null);
                  setKeyboardTarget('callout');
                  setIsPickingFocus(false);
                  setActiveTab('effects');
                }
              }}
              onUpdateCallout={handleUpdateCallout}
              onDeleteCallout={handleDeleteCallout}
              onSelectMediaOverlay={(id) => {
                setSelectedMediaOverlayId(id);
                if (id) {
                  setSelectedSegmentId(null);
                  setSelectedOverlayId(null);
                  setSelectedCalloutId(null);
                  setSelectedTransition(null);
                  setKeyboardTarget('media');
                  setIsPickingFocus(false);
                  setActiveTab('overlay');
                }
              }}
              onUpdateMediaOverlay={handleUpdateMediaOverlay}
              onDeleteMediaOverlay={handleDeleteMediaOverlay}
              onClearSelection={handleClearStageSelection}
              onOpenShortcuts={() => setShowShortcutsModal(true)}
            />

            <TimelineEditor
              t={t}
              duration={editedDuration}
              maxSourceDuration={source.duration}
              currentTime={currentTime}
              clipSegments={clipSegments}
              selectedClipId={selectedClipId}
              selectedTransition={selectedTransition}
              zoomSegments={zoomSegments}
              selectedSegmentId={selectedSegmentId}
              overlaySegments={overlaySegments}
              selectedOverlayId={selectedOverlayId}
              calloutLayers={calloutLayers}
              selectedCalloutId={selectedCalloutId}
              mediaOverlays={mediaOverlays}
              selectedMediaOverlayId={selectedMediaOverlayId}
              keyboardTarget={keyboardTarget}
              canSplitAtPlayhead={canSplitAtPlayhead}
              canUndo={pastHistory.length > 0}
              canRedo={futureHistory.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onOpenSaveProject={() => setShowSaveModal(true)}
              onSeek={handleSeek}
              onScrubStart={handleScrubStart}
              onScrubEnd={handleScrubEnd}
              onSelectClip={(id) => {
                setSelectedClipId(id);
                if (id) {
                  setKeyboardTarget('clip');
                }
              }}
              onSelectTransition={(slot) => {
                setSelectedTransition(slot);
                if (slot) {
                  setSelectedSegmentId(null);
                  setSelectedOverlayId(null);
                  setSelectedCalloutId(null);
                  setSelectedMediaOverlayId(null);
                  setKeyboardTarget('transition');
                  setIsPickingFocus(false);
                  setActiveTab('effects');
                }
              }}
              onClearTransition={(clipId, edge) => {
                handleClearClipTransition(clipId, edge);
                if (
                  selectedTransition?.clipId === clipId &&
                  selectedTransition?.edge === edge
                ) {
                  setSelectedTransition(null);
                  setKeyboardTarget((curr) => (curr === 'transition' ? null : curr));
                }
              }}
              onUpdateTransition={handleUpdateClipTransition}
              onAddTransitionAtPlayhead={handleAddTransitionAtPlayhead}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onTrimClip={handleTrimClip}
              onDeleteClip={handleDeleteClip}
              onSelectSegment={(id) => {
                setSelectedSegmentId(id);
                if (id) {
                  setSelectedOverlayId(null);
                  setSelectedCalloutId(null);
                  setSelectedMediaOverlayId(null);
                  setSelectedTransition(null);
                  setKeyboardTarget('zoom');
                  setActiveTab('zoom');
                }
              }}
              onUpdateSegment={handleUpdateSegment}
              onAddZoom={handleAddZoomAtPlayhead}
              onDuplicateSegment={handleDuplicateSegment}
              onDeleteSegment={handleDeleteSegment}
              onAddSpotlight={handleAddSpotlightAtPlayhead}
              onAddBlur={handleAddBlurAtPlayhead}
              onSelectOverlay={(id) => {
                setSelectedOverlayId(id);
                if (id) {
                  setSelectedSegmentId(null);
                  setSelectedCalloutId(null);
                  setSelectedMediaOverlayId(null);
                  setSelectedTransition(null);
                  setKeyboardTarget('overlay');
                  setIsPickingFocus(false);
                  setActiveTab('effects');
                }
              }}
              onUpdateOverlay={handleUpdateOverlay}
              onDuplicateOverlay={handleDuplicateOverlay}
              onDeleteOverlay={handleDeleteOverlay}
              onAddCallout={handleAddCalloutAtPlayhead}
              onSelectCallout={(id) => {
                setSelectedCalloutId(id);
                if (id) {
                  setSelectedSegmentId(null);
                  setSelectedOverlayId(null);
                  setSelectedMediaOverlayId(null);
                  setSelectedTransition(null);
                  setKeyboardTarget('callout');
                  setIsPickingFocus(false);
                  setActiveTab('effects');
                }
              }}
              onUpdateCallout={handleUpdateCallout}
              onDuplicateCallout={handleDuplicateCallout}
              onDeleteCallout={handleDeleteCallout}
              onSelectMediaOverlay={(id) => {
                setSelectedMediaOverlayId(id);
                if (id) {
                  setSelectedSegmentId(null);
                  setSelectedOverlayId(null);
                  setSelectedCalloutId(null);
                  setSelectedTransition(null);
                  setKeyboardTarget('media');
                  setIsPickingFocus(false);
                  setActiveTab('overlay');
                }
              }}
              onUpdateMediaOverlay={handleUpdateMediaOverlay}
              onSplitMediaOverlay={handleSplitMediaOverlay}
              onDuplicateMediaOverlay={handleDuplicateMediaOverlay}
              onDeleteMediaOverlay={handleDeleteMediaOverlay}
              onOpenMediaOverlaysTab={() => setActiveTab('overlay')}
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
            isPlaying={isPlaying}
            sourceWidth={source.width}
            sourceHeight={source.height}
            clipSegments={clipSegments}
            selectedTransition={selectedTransition}
            onSelectTransition={setSelectedTransition}
            onUpdateTransition={handleUpdateClipTransition}
            selectedSegment={selectedSegment}
            zoomSegmentsCount={zoomSegments.length}
            isPickingFocus={isPickingFocus}
            onTogglePickFocus={() => {
              setIsPickingFocus((p) => !p);
            }}
            onSeek={handleSeek}
            onUpdateSegment={handleUpdateSegment}
            onDuplicateSegment={handleDuplicateSegment}
            onDeleteSegment={handleDeleteSegment}
            onAddZoom={handleAddZoomAtPlayhead}
            onApplyWhooshToAll={(
              whooshSound: WhooshSoundType,
              whooshVolume: number,
              whooshCustomUrl?: string | null,
              whooshCustomName?: string | null
            ) => {
              recordUndoCheckpoint();
              setZoomSegments((prev) =>
                prev.map((seg) => ({
                  ...seg,
                  whooshSound,
                  whooshVolume,
                  ...(whooshSound === 'custom'
                    ? { whooshCustomUrl, whooshCustomName }
                    : {}),
                }))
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
            cursorTrackCount={source.cursorTrack?.length || 0}
            selectedOverlay={selectedOverlay}
            onUpdateOverlay={handleUpdateOverlay}
            onDuplicateOverlay={handleDuplicateOverlay}
            onDeleteOverlay={handleDeleteOverlay}
            onAddSpotlight={handleAddSpotlightAtPlayhead}
            onAddBlur={handleAddBlurAtPlayhead}
            selectedCallout={selectedCallout}
            onAddCallout={handleAddCalloutAtPlayhead}
            onUpdateCallout={handleUpdateCallout}
            onDuplicateCallout={handleDuplicateCallout}
            onDeleteCallout={handleDeleteCallout}
            audioConfig={audioConfig}
            sourceHasAudio={source.hasAudio}
            onUpdateAudio={handleUpdateAudio}
            onUploadBgm={handleUploadBgm}
            onRemoveBgm={handleRemoveBgm}
            mediaOverlays={mediaOverlays}
            selectedMediaOverlay={selectedMediaOverlay}
            webcamStatus={mediaOverlayMgr.webcamStatus}
            webcamError={mediaOverlayMgr.webcamError}
            cameraDevices={mediaOverlayMgr.cameraDevices}
            activeDeviceId={mediaOverlayMgr.activeDeviceId}
            onSelectMediaOverlay={(id) => {
              setSelectedMediaOverlayId(id);
              if (id) {
                setSelectedSegmentId(null);
                setSelectedOverlayId(null);
                setSelectedCalloutId(null);
                setSelectedTransition(null);
                setKeyboardTarget('media');
                setIsPickingFocus(false);
              }
            }}
            onAddWebcamOverlay={handleAddWebcamOverlay}
            onStopWebcamOverlay={handleStopWebcamOverlay}
            onSwitchCamera={handleSwitchCamera}
            onUploadMediaOverlayImage={handleUploadMediaOverlayImage}
            onUploadMediaOverlayVideo={handleUploadMediaOverlayVideo}
            onUpdateMediaOverlay={handleUpdateMediaOverlay}
            onSplitMediaOverlay={handleSplitMediaOverlay}
            onDuplicateMediaOverlay={handleDuplicateMediaOverlay}
            onDeleteMediaOverlay={handleDeleteMediaOverlay}
          />
        </div>
      )}

      {/* Replace Source & Saved Projects Modal */}
      {showSourceModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 dark:bg-black/75 backdrop-blur-xs p-3 md:p-5 overflow-y-auto">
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
              mediaOverlays={mediaOverlays}
              selectedMediaOverlayId={selectedMediaOverlayId}
              webcamStream={mediaOverlayMgr.webcamStream}
              webcamStatus={mediaOverlayMgr.webcamStatus}
              webcamError={mediaOverlayMgr.webcamError}
              cameraDevices={mediaOverlayMgr.cameraDevices}
              activeDeviceId={mediaOverlayMgr.activeDeviceId}
              onSelectMediaOverlay={setSelectedMediaOverlayId}
              onAddWebcamOverlay={handleAddWebcamOverlay}
              onStopWebcamOverlay={handleStopWebcamOverlay}
              onSwitchCamera={handleSwitchCamera}
              onUploadMediaOverlayImage={handleUploadMediaOverlayImage}
              onUploadMediaOverlayVideo={handleUploadMediaOverlayVideo}
              onUpdateMediaOverlay={handleUpdateMediaOverlay}
              onDeleteMediaOverlay={handleDeleteMediaOverlay}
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

      {/* Customizable Keyboard Shortcuts Modal */}
      {showShortcutsModal && (
        <ShortcutsModal
          t={t}
          shortcuts={shortcuts}
          onUpdateShortcuts={setShortcuts}
          onClose={() => setShowShortcutsModal(false)}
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
              calloutLayers,
              mediaOverlays,
              liveWebcamVideo: mediaOverlayMgr.webcamVideoElement,
              background,
              frame,
              cursor,
              audioConfig,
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

      {/* Hardware-bound License Activation Modal */}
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

      {/* Branded Desktop Camera Permission Dialog (replaces http://tauri.localhost) */}
      {showDesktopCamPermModal && (
        <div
          onClick={() => resolveDesktopCameraPermission(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 dark:bg-black/75 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#F7F5F0] border border-[#DDD8CE] dark:bg-[#161D2E] dark:border-[#344263] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#4F6EF7]/15 border border-[#4F6EF7]/30 flex items-center justify-center shrink-0">
                  <Camera className="w-4 h-4 text-[#4F6EF7]" />
                </div>
                <h3 className="text-sm font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                  {t.desktopCamPermTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => resolveDesktopCameraPermission(false)}
                aria-label={t.closeBtn}
                className="p-1 rounded-lg text-[#5F6570] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#4A4F5A] dark:text-[#CBD5E1] leading-relaxed">
              {t.desktopCamPermBody}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => resolveDesktopCameraPermission(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#333740] border border-[#D3CDC1] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:text-[#CBD5E1] dark:border-[#38476B] transition-colors cursor-pointer"
              >
                {t.desktopCamPermDeny}
              </button>
              <button
                type="button"
                onClick={() => resolveDesktopCameraPermission(true)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#4F6EF7] hover:bg-[#3F5EE6] text-white transition-colors cursor-pointer"
              >
                {t.desktopCamPermAllow}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden Admin Batch Seeder Modal (?admin=licenses) */}
      {showAdminLicensesModal && (
        <AdminLicensesModal onClose={() => setShowAdminLicensesModal(false)} />
      )}

      <OfflineIndicator lang={lang} />
    </div>
  );
}
