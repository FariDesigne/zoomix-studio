import { Language, ShortcutActionId } from '../types/studio';

export interface Translations {
  brandName: string;
  navSource: string;
  navSaveProject: string;
  navStyle: string;
  langSwitch: string;
  themeLightLabel: string;
  themeDarkLabel: string;
  switchToLightTheme: string;
  switchToDarkTheme: string;
  exportCta: string;

  // Empty / Source Stage
  heroTitle: string;
  recordScreenBtn: string;
  uploadCardTitle: string;
  uploadDropLabel: string;
  loadSampleBtn: string;
  generatingSample: string;
  dropHint: string;

  // Screen Recorder Options
  recorderTitle: string;
  systemAudioLabel: string;
  micAudioLabel: string;
  fpsLabel: string;
  recordingQualityLabel: string;
  qualityMediumLabel: string;
  qualityGoodLabel: string;
  qualityExcellentLabel: string;
  qualityMediumHint: string;
  qualityGoodHint: string;
  qualityExcellentHint: string;
  startRecordingBtn: string;
  stopRecordingBtn: string;
  pauseRecordingBtn: string;
  resumeRecordingBtn: string;
  cancelBtn: string;
  recordingLive: string;
  recordingPaused: string;
  countdownLabel: string;
  browserNoScreenCapture: string;
  systemAudioMissingNotice: string;
  micDeniedNotice: string;
  screenDeniedNotice: string;
  iframeBlockedNotice: string;
  openInNewTabBtn: string;
  fileDecodeError: string;
  capturePickerTitle: string;
  captureFilterAll: string;
  captureFilterWindows: string;
  captureFilterScreens: string;
  captureTabFullScreen: string;
  captureTabWindow: string;
  captureStartSharingBtn: string;
  captureSystemAudioToggle: string;
  captureLoadingSources: string;
  captureSourceScreenLabel: string;
  captureSourceWindowLabel: string;
  capturePickerEmpty: string;
  captureRefreshBtn: string;
  includeWindowPopupsLabel: string;
  includeWindowPopupsHint: string;

  // Preview & Transport
  playLabel: string;
  pauseLabel: string;
  addZoomHere: string;
  pickFocusPoint: string;
  pickingFocusHint: string;
  traceCursorBtn: string;
  tracingCursorHint: string;
  followCursorInZoomLabel: string;
  followCursorToolbarBtn: string;
  clearCursorTrackBtn: string;
  cursorTrackPointsCount: (count: number) => string;
  speedLabel: string;
  mutePreview: string;
  unmutePreview: string;
  sourceMeta: (w: number, h: number, origin: string) => string;
  originRecorded: string;
  originUploaded: string;
  originSample: string;

  // Timeline
  timelineTitle: string;
  zoomTrackLabel: string;
  noZoomSegmentsHint: string;
  segmentLabel: (index: number, scale: string) => string;
  deleteSegment: string;
  duplicateSegment: string;
  autoGenerateZooms: string;
  undoBtn: string;
  redoBtn: string;

  // Inspector Tabs
  tabZoom: string;
  tabEffects: string;
  tabOverlay: string;
  tabAudio: string;
  tabFrame: string;
  tabBackground: string;
  tabCursor: string;

  // Fullscreen & Keyboard Shortcuts
  fullscreenPreviewBtn: string;
  exitFullscreenBtn: string;
  shortcutsBtn: string;
  shortcutsModalTitle: string;
  shortcutsModalSubtitle: string;
  shortcutsResetBtn: string;
  shortcutsPressKeyHint: string;
  shortcutActionLabels: Record<ShortcutActionId, string>;

  // Callouts & Annotations
  calloutTrackLabel: string;
  addCalloutTextBtn: string;
  addCalloutArrowBtn: string;
  addCalloutBoxBtn: string;
  calloutTextTag: string;
  calloutArrowTag: string;
  calloutBoxTag: string;
  calloutTextLabel: string;
  calloutFontSizeLabel: string;
  calloutTextColorLabel: string;
  calloutBgColorLabel: string;
  calloutBgOpacityLabel: string;
  calloutStrokeWidthLabel: string;
  calloutRadiusLabel: string;
  calloutDragHint: string;
  calloutArrowHint: string;

  // Advanced Audio & BGM
  audioSectionTitle: string;
  audioSourceVolumeLabel: string;
  audioFadeInLabel: string;
  audioFadeOutLabel: string;
  audioBgmTitle: string;
  audioBgmUploadBtn: string;
  audioBgmReplaceBtn: string;
  audioBgmRemoveBtn: string;
  audioBgmVolumeLabel: string;
  audioBgmReplaceOriginalLabel: string;
  audioBgmLoopLabel: string;
  audioNoTrackNotice: string;

  // 5 Zoomix Transitions
  zoomTransitionTitle: string;
  zoomTransitionIntroLabel: string;
  zoomTransitionSeamLabel: (index: number) => string;
  zoomTransitionOutroLabel: string;
  zoomTransitionDurationLabel: string;
  zoomTransitionNone: string;
  zoomTransitionInPunch: string;
  zoomTransitionOutReveal: string;
  zoomTransitionWhipPan: string;
  zoomTransitionTiltSpin: string;
  zoomTransitionPortalBlur: string;
  zoomTransitionClearBtn: string;
  addTransitionBtn: string;

  // Timeline Tools (Cut, Spotlight, Blur)
  timelineZoomLabel: string;
  splitClipBtn: string;
  splitClipDisabledHint: string;
  deleteClipBtn: string;
  clipTrackLabel: string;
  addSpotlightBtn: string;
  addBlurBtn: string;
  spotlightTrackLabel: string;
  blurTrackLabel: string;
  spotlightSegmentLabel: (index: number) => string;
  blurSegmentLabel: (index: number) => string;

  // Effects Inspector (Spotlight & Blur)
  noEffectSelectedTitle: string;
  noEffectSelectedBody: string;
  effectShapeLabel: string;
  shapeCircle: string;
  shapeSquare: string;
  shapeRectangle: string;
  blurTargetLabel: string;
  blurTargetInside: string;
  blurTargetOutside: string;

  // Media Overlay & Webcam
  mediaOverlayTitle: string;
  mediaOverlaySubtitle: string;
  mediaOverlayEnableLabel: string;
  mediaOverlayAddWebcam: string;
  mediaOverlayAddImage: string;
  mediaOverlayAddVideo: string;
  mediaOverlayEmptyTitle: string;
  mediaOverlayEmptyBody: string;
  mediaOverlayDragHint: string;
  mediaOverlayLayersLabel: string;
  mediaOverlayCameraLabel: string;
  mediaOverlayDefaultCamera: string;
  mediaOverlayStopCam: string;
  mediaOverlayStartCam: string;
  mediaOverlayMirrorLabel: string;
  mediaOverlaySizeLabel: string;
  mediaOverlayRadiusLabel: string;
  mediaOverlayBorderWidthLabel: string;
  mediaOverlayBorderColorLabel: string;
  mediaOverlayShadowLabel: string;
  mediaOverlayOpacityLabel: string;
  mediaOverlayPositionLabel: string;
  mediaOverlayAlwaysVisible: string;
  mediaOverlayLoopLabel: string;
  mediaOverlayMuteLabel: string;
  mediaOverlayWebcamTag: string;
  mediaOverlayImageTag: string;
  mediaOverlayVideoTag: string;
  mediaOverlayPermissionError: string;
  desktopCamPermTitle: string;
  desktopCamPermBody: string;
  desktopCamPermAllow: string;
  desktopCamPermDeny: string;
  mediaOverlaySnapBR: string;
  mediaOverlaySnapBL: string;
  mediaOverlaySnapTR: string;
  mediaOverlaySnapTL: string;
  mediaOverlaySnapCenter: string;
  mediaOverlaySetupHint: string;
  mediaOverlayTrackLabel: string;
  splitMediaOverlayBtn: string;
  splitMediaDisabledHint: string;
  cursorTabLabel: string;
  overlayTabLabel: string;
  spotlightIntensityLabel: string;
  blurIntensityLabel: string;
  effectFeatherLabel: string;
  effectRadiusLabel: string;
  effectFadeLabel: string;
  onCanvasDragHint: string;

  // Zoom Inspector
  noSegmentSelectedTitle: string;
  noSegmentSelectedBody: string;
  zoomScaleLabel: string;
  startTimeLabel: string;
  endTimeLabel: string;
  transitionLabel: string;
  easingLabel: string;
  easingCubic: string;
  easingExpo: string;
  easingSpring: string;
  easingLinear: string;
  focusPositionLabel: string;
  focusResetCenter: string;
  focusFollowingCursorHint: string;
  pickOnCanvasBtn: string;
  threeDMotionLabel: string;
  threeDResetFlat: string;
  threeDPresetFlat: string;
  threeDPresetDynamic: string;
  threeDPresetTiltLeft: string;
  threeDPresetTiltRight: string;
  threeDPresetTiltUp: string;
  threeDPresetTiltDown: string;
  threeDPresetSweep: string;
  threeDPresetCustom: string;
  threeDRotateXLabel: string;
  threeDRotateYLabel: string;
  threeDRotateZLabel: string;
  threeDPerspectiveLabel: string;
  zoomCardScaleLabel: string;
  zoomCardOffsetXLabel: string;
  zoomCardOffsetYLabel: string;
  zoomCardOffsetReset: string;
  whooshSoundLabel: string;
  whooshNone: string;
  whooshSoft: string;
  whooshCinematic: string;
  whooshModern: string;
  whooshVolumeLabel: string;
  whooshPreviewBtn: string;
  whooshApplyAllBtn: string;
  whooshAddCustomBtn: string;
  whooshReplaceCustomBtn: string;
  whooshCustomActiveLabel: string;
  whooshRemoveCustomTitle: string;

  // Frame Inspector
  aspectRatioLabel: string;
  aspectAuto: string;
  freeZoomSectionLabel: string;
  freeScaleLabel: string;
  freeOffsetXLabel: string;
  freeOffsetYLabel: string;
  freeFillBtn: string;
  freeResetBtn: string;
  paddingLabel: string;
  radiusLabel: string;
  shadowLabel: string;
  shadowPositionLabel: string;
  shadowPosCenter: string;
  shadowPosBottom: string;
  shadowPosTop: string;
  shadowPosRight: string;
  shadowPosLeft: string;
  shadowPosXLabel: string;
  shadowPosYLabel: string;
  windowBarLabel: string;
  windowBarThemeDark: string;
  windowBarThemeLight: string;

  // Background Inspector
  bgTypeLabel: string;
  bgGradient: string;
  bgSolid: string;
  bgImage: string;
  solidColorLabel: string;
  uploadBgImage: string;
  removeBgImage: string;
  bgBlurLabel: string;
  bgDimLabel: string;
  rotateGradientTitle: string;

  // Cursor Inspector & Pre-Recording Studio
  cursorPanelTitle: string;
  cursorPreviewTestHint: string;
  cursorSizeMultiplierLabel: string;
  cursorSizeReset: string;
  cursorStyleLabel: string;
  cursorCatClassic: string;
  cursorCatModern: string;
  cursorCatHand: string;
  cursorCatColored: string;
  clickEffectLabel: string;
  clickModeNone: string;
  clickModeDefault: string;
  clickModeRipple: string;
  effectRing: string;
  effectDiffusion: string;
  effectSpotlight: string;
  effectSparkle: string;
  effectFirework: string;
  effectTarget: string;
  cursorClickSoundLabel: string;
  hideCursorIdleLabel: string;
  cursorSpotlightLabel: string;
  cursorSizeLabel: string;
  cursorOpacityLabel: string;
  cursorSpeedLabel: string;
  cursorModeLabel: string;
  cursorModeCustom: string;
  cursorModeMergeOriginal: string;
  cursorMergeHint: string;
  cursorAutoTransformDesktopHint: string;
  cursorAutoTransformWebHint: string;
  cursorAutoTrackedSummary: (count: number) => string;
  cursorAutoTraceBtn: string;
  cursorAutoTraceSlowBtn: string;
  cursorAutoTraceStopBtn: string;
  cursorManualTraceBtn: string;
  cursorHowToTitle: string;
  cursorHowToBody: string;

  // Export Modal
  exportModalTitle: string;
  exportResolutionLabel: string;
  exportResolutionSource: string;
  exportFpsLabel: string;
  exportFormatLabel: string;
  exportQualityLabel: string;
  exportQualityMedium: string;
  exportQualityGood: string;
  exportQualityExcellent: string;
  exportCodecUnsupportedTag: string;
  exportBrowserSupportWarning: string;
  exportAudioMissingWarning: string;
  exportSaveFolderLabel: string;
  exportSaveFolderAutoAsk: string;
  exportSaveFolderDefaultHint: string;
  chooseExportFolderBtn: string;
  changeExportFolderBtn: string;
  openFileLocationBtn: string;
  downloadCopyBtn: string;
  exportSavedPathLabel: string;
  startExportBtn: string;
  cancelExportBtn: string;
  exportingProgress: (pct: number) => string;
  exportTimeRemaining: (secs: number) => string;
  exportCompleteTitle: string;
  downloadAgainBtn: string;
  closeBtn: string;
  exportFailedError: string;

  // Saved Projects
  savedProjectsTitle: string;
  savedProjectsEmpty: string;
  openProjectBtn: string;
  deleteProjectBtn: string;
  confirmDeleteBtn: string;
  cancelDeleteBtn: string;
  saveModalTitle: string;
  projectNameLabel: string;
  saveProjectBtn: string;
  saveAsNewBtn: string;
  projectSavedNotice: string;
  projectLoadError: string;
  zoomsCountLabel: (count: number) => string;

  // Licensing & Trial Mode
  activateFullBtn: string;
  proBadge: string;
  trialBadge: string;
  licenseModalTitle: string;
  licenseFeatureNotice: (feature: string) => string;
  licenseInputLabel: string;
  licensePlaceholder: string;
  licenseActivateBtn: string;
  licenseActivatingBtn: string;
  licenseHardwareIdLabel: string;
  licenseInvalidError: string;
  licenseNotFoundError: string;
  licenseBoundOtherDeviceError: string;
  licenseRevokedError: string;
  licenseNetworkError: string;
  licenseSuccessTitle: string;
  licenseSuccessBody: string;
  licenseActiveKeyLabel: string;
  licenseOfflineNote: string;
  proBenefits: string[];
  trialRecordingLimitHint: string;
  trialImportLimitHint: string;
  importDurationLimitNotice: string;
  uploadDurationProFeature: string;
  recordingLimitReachedNotice: string;
  exportTrialLimitNotice: string;
  exportWatermarkNote: string;
  exportFullDurationFeature: string;
  langRestartRequiredNotice: string;
}

const ar: Translations = {
  brandName: 'Zoomix Studio',
  navSource: 'المشاريع والمصدر',
  navSaveProject: 'حفظ المشروع',
  navStyle: 'إعادة التنسيق',
  langSwitch: 'English',
  themeLightLabel: 'الفاتح',
  themeDarkLabel: 'الداكن',
  switchToLightTheme: 'التبديل إلى الوضع الفاتح',
  switchToDarkTheme: 'التبديل إلى الوضع الداكن',
  exportCta: 'تصدير الفيديو',

  heroTitle: 'اصنع شروحات شاشة بحركة زوم سينمائية',
  recordScreenBtn: 'تسجيل الشاشة',
  uploadCardTitle: 'استيراد فيديو',
  uploadDropLabel: 'اختر ملف فيديو أو اسحبه هنا',
  loadSampleBtn: 'تجربة فيديو توضيحي جاهز',
  generatingSample: 'جاري تجهيز الفيديو التوضيحي...',
  dropHint: 'MP4 · WebM · MOV',

  recorderTitle: 'إعدادات تسجيل الشاشة',
  systemAudioLabel: 'تضمين صوت النظام أو التبويب',
  micAudioLabel: 'تضمين صوت الميكروفون',
  fpsLabel: 'معدل الإطارات',
  recordingQualityLabel: 'دقة التسجيل',
  qualityMediumLabel: '720p',
  qualityGoodLabel: '1080p',
  qualityExcellentLabel: '4K',
  qualityMediumHint: '720p HD · جودة واضحة وحجم خفيف',
  qualityGoodHint: '1080p Full HD · دقة عالية ومتوازنة',
  qualityExcellentHint: '4K · الدقة الأصلية الكاملة (طبق الأصل)',
  startRecordingBtn: 'بدء التسجيل الآن',
  stopRecordingBtn: 'إنهاء وتحرير الفيديو',
  pauseRecordingBtn: 'إيقاف مؤقت',
  resumeRecordingBtn: 'استئناف',
  cancelBtn: 'إلغاء',
  recordingLive: 'جاري التسجيل المباشر',
  recordingPaused: 'التسجيل متوقف مؤقتاً',
  countdownLabel: 'يبدأ التسجيل خلال',
  browserNoScreenCapture:
    'تعذر الوصول لواجهة تسجيل الشاشة هنا. يمكنك رفع فيديو من جهازك أو تجربة العرض الجاهز.',
  systemAudioMissingNotice:
    'لم يصل مسار صوت للنظام من نافذة المشاركة؛ تم التسجيل بدون صوت النظام.',
  micDeniedNotice: 'تعذر الوصول إلى الميكروفون. تم المتابعة بدونه.',
  screenDeniedNotice: 'تم إلغاء مشاركة الشاشة.',
  iframeBlockedNotice:
    'نافذة المعاينة تمنع تسجيل الشاشة. افتح التطبيق في تبويب مستقل أو ارفع فيديو من جهازك.',
  openInNewTabBtn: 'فتح في تبويب مستقل',
  fileDecodeError: 'تعذر تشغيل صيغة هذا الفيديو. يُنصح بملف MP4 أو WebM.',
  capturePickerTitle: 'اختر ما تريد مشاركته',
  captureFilterAll: 'الكل',
  captureFilterWindows: 'النوافذ المفتوحة',
  captureFilterScreens: 'الشاشات',
  captureTabFullScreen: 'الشاشة بالكامل',
  captureTabWindow: 'نافذة',
  captureStartSharingBtn: 'بدء المشاركة',
  captureSystemAudioToggle: 'تضمين صوت النظام',
  captureLoadingSources: 'جاري فحص الشاشات والنوافذ المفتوحة...',
  captureSourceScreenLabel: 'شاشة كاملة',
  captureSourceWindowLabel: 'نافذة برنامج',
  capturePickerEmpty: 'لم يتم العثور على نوافذ أو شاشات متاحة.',
  captureRefreshBtn: 'تحديث القائمة',
  includeWindowPopupsLabel: 'إظهار النوافذ المنبثقة (عند تصوير نافذة)',
  includeWindowPopupsHint: 'التقاط القوائم والحوارات العائمة فوق النافذة',

  playLabel: 'تشغيل',
  pauseLabel: 'إيقاف',
  addZoomHere: 'زوم',
  pickFocusPoint: 'تحديد نقطة التركيز',
  pickingFocusHint: 'انقر أو اسحب داخل الشاشة لتوجيه الزوم (Enter للإنهاء)',
  traceCursorBtn: 'تتبع الماوس مباشرة',
  tracingCursorHint: 'شغّل الفيديو أو اسحب/انقر فوق الشاشة لتسجيل مسار المؤشر (Esc للإنهاء)',
  followCursorInZoomLabel: 'متابعة عدسة الزوم لحركة المؤشر',
  followCursorToolbarBtn: 'متابعة المؤشر',
  clearCursorTrackBtn: 'مسح المسار',
  cursorTrackPointsCount: (count) => `${count} نقطة مسجلة`,
  speedLabel: 'السرعة',
  mutePreview: 'كتم الصوت',
  unmutePreview: 'تشغيل الصوت',
  sourceMeta: (w, h, origin) => `${w} × ${h} · ${origin}`,
  originRecorded: 'تسجيل شاشة',
  originUploaded: 'ملف مرفوع',
  originSample: 'مشروع تجريبي',

  timelineTitle: 'الخط الزمني للزوم',
  zoomTrackLabel: 'نقاط التكبير',
  noZoomSegmentsHint: 'لا توجد نقاط زوم بعد. اضغط «زوم» لإضافة نقطة تكبير.',
  segmentLabel: (index, scale) => `زوم ${index} · ${scale}x`,
  deleteSegment: 'حذف',
  duplicateSegment: 'تكرار',
  autoGenerateZooms: 'توزيع زوم',
  undoBtn: 'تراجع (Ctrl+Z)',
  redoBtn: 'إعادة (Ctrl+Y)',

  tabZoom: 'الزوم',
  tabEffects: 'التأثيرات',
  tabOverlay: 'الكاميرا',
  tabAudio: 'الصوت',
  tabFrame: 'الإطار',
  tabBackground: 'الخلفية',
  tabCursor: 'المؤشر',

  fullscreenPreviewBtn: 'ملء الشاشة',
  exitFullscreenBtn: 'إنهاء ملء الشاشة',
  shortcutsBtn: 'الاختصارات',
  shortcutsModalTitle: 'اختصارات لوحة المفاتيح السريعة',
  shortcutsModalSubtitle: 'انقر على أي اختصار ثم اضغط المفتاح الجديد لتخصيصه',
  shortcutsResetBtn: 'استعادة الافتراضي',
  shortcutsPressKeyHint: 'اضغط مفتاحاً...',
  shortcutActionLabels: {
    playPause: 'تشغيل / إيقاف مؤقت',
    splitClip: 'قص المقطع عند المؤشر',
    addZoom: 'إضافة زوم سريع عند المؤشر',
    prevFrame: 'رجوع إطاراً واحداً',
    nextFrame: 'تقدّم إطاراً واحداً',
    toggleMute: 'كتم / تشغيل الصوت',
    toggleFullscreen: 'معاينة بملء الشاشة',
  },

  calloutTrackLabel: 'الشروحات',
  addCalloutTextBtn: 'نص',
  addCalloutArrowBtn: 'سهم',
  addCalloutBoxBtn: 'مربع تمييز',
  calloutTextTag: 'نص توضيحي',
  calloutArrowTag: 'سهم إشارة',
  calloutBoxTag: 'مربع تمييز',
  calloutTextLabel: 'النص المعروض',
  calloutFontSizeLabel: 'حجم الخط',
  calloutTextColorLabel: 'لون العنصر',
  calloutBgColorLabel: 'لون الخلفية',
  calloutBgOpacityLabel: 'شفافية الخلفية',
  calloutStrokeWidthLabel: 'سماكة الخط',
  calloutRadiusLabel: 'استدارة الزوايا',
  calloutDragHint: 'اسحب الشرح مباشرة على الشاشة لتغيير موضعه',
  calloutArrowHint: 'اسحب دائرة البداية أو رأس السهم مباشرة على الشاشة',

  audioSectionTitle: 'التحكم المتقدم في الصوت',
  audioSourceVolumeLabel: 'مستوى الصوت الأصلي',
  audioFadeInLabel: 'تدرج دخول الصوت (Fade In)',
  audioFadeOutLabel: 'تدرج خروج الصوت (Fade Out)',
  audioBgmTitle: 'موسيقى خلفية مدمجة',
  audioBgmUploadBtn: 'رفع ملف موسيقى خلفية',
  audioBgmReplaceBtn: 'تغيير الملف',
  audioBgmRemoveBtn: 'إزالة',
  audioBgmVolumeLabel: 'مستوى موسيقى الخلفية',
  audioBgmReplaceOriginalLabel: 'استبدال الصوت الأصلي بالكامل',
  audioBgmLoopLabel: 'تكرار موسيقى الخلفية تلقائياً',
  audioNoTrackNotice: 'الفيديو الأصلي صامت؛ يمكنك إضافة موسيقى خلفية أدناه.',

  zoomTransitionTitle: 'انتقالات الزوم (Zoomix)',
  zoomTransitionIntroLabel: 'انتقال بداية الفيديو',
  zoomTransitionSeamLabel: (index) => `انتقال القص #${index}`,
  zoomTransitionOutroLabel: 'انتقال نهاية الفيديو',
  zoomTransitionDurationLabel: 'مدة الانتقال',
  zoomTransitionNone: 'بدون انتقال',
  zoomTransitionInPunch: 'زوم اندفاعي للداخل',
  zoomTransitionOutReveal: 'زوم كشف للخارج',
  zoomTransitionWhipPan: 'انزلاق زوم خاطف',
  zoomTransitionTiltSpin: 'التفاف زوم 3D',
  zoomTransitionPortalBlur: 'بوابة زوم ضبابية',
  zoomTransitionClearBtn: 'إزالة الانتقال',
  addTransitionBtn: 'انتقالة',

  timelineZoomLabel: 'تكبير الخط الزمني',
  splitClipBtn: 'قص المقطع',
  splitClipDisabledHint: 'حرّك المؤشر داخل المقطع للقص',
  deleteClipBtn: 'حذف المقطع المحدد',
  clipTrackLabel: 'المقاطع',
  addSpotlightBtn: 'إضاءة مسلّطة',
  addBlurBtn: 'ضبابية',
  spotlightTrackLabel: 'إضاءة مسلّطة',
  blurTrackLabel: 'ضبابية',
  spotlightSegmentLabel: (index) => `إضاءة مسلّطة ${index}`,
  blurSegmentLabel: (index) => `ضبابية ${index}`,

  noEffectSelectedTitle: 'اختر تأثيراً أو أضف إضاءة مسلّطة / ضبابية',
  noEffectSelectedBody:
    'استخدم أيقونة الإضاءة المسلّطة أو الضبابية فوق الخط الزمني، ثم حرّكه وغيّر شكله مباشرة بالماوس على الشاشة.',
  effectShapeLabel: 'الشكل (قابل للتعديل بالماوس على الشاشة)',
  shapeCircle: 'دائرة',
  shapeSquare: 'مربع',
  shapeRectangle: 'مستطيل',
  blurTargetLabel: 'منطقة الضبابية',
  blurTargetInside: 'داخل الشكل',
  blurTargetOutside: 'خارج الشكل',
  spotlightIntensityLabel: 'شدة التظليل المحيط',
  blurIntensityLabel: 'قوة الضبابية',
  effectFeatherLabel: 'نعومة الحواف',
  effectRadiusLabel: 'استدارة الزوايا',
  effectFadeLabel: 'مدة الظهور والاختفاء',
  onCanvasDragHint: 'اسحب الشكل لتحريكه أو اسحب الحواف لتغيير حجمه بالماوس',

  mediaOverlayTitle: 'طبقة الكاميرا / صورة / فيديو',
  mediaOverlaySubtitle: 'أضف كاميرا ويب أو شعار أو فيديو فوق الشاشة واسحبه لأي مكان',
  mediaOverlayEnableLabel: 'تضمين طبقة كاميرا / وسائط فوق التسجيل',
  mediaOverlayAddWebcam: 'كاميرا ويب',
  mediaOverlayAddImage: 'صورة',
  mediaOverlayAddVideo: 'فيديو',
  mediaOverlayEmptyTitle: 'لا توجد طبقات وسائط بعد',
  mediaOverlayEmptyBody: 'أضف كاميرا ويب أو صورة أو فيديو لعرضه كطبقة عائمة فوق الشاشة.',
  mediaOverlayDragHint: 'اسحب العنصر مباشرة على الشاشة أو استخدم مقابض الزوايا',
  mediaOverlayLayersLabel: 'الطبقات المضافة',
  mediaOverlayCameraLabel: 'اختيار الكاميرا',
  mediaOverlayDefaultCamera: 'الكاميرا الافتراضية',
  mediaOverlayStopCam: 'إيقاف الكاميرا',
  mediaOverlayStartCam: 'تشغيل الكاميرا',
  mediaOverlayMirrorLabel: 'عكس أفقي (مرآة)',
  mediaOverlaySizeLabel: 'الحجم',
  mediaOverlayRadiusLabel: 'استدارة الحواف',
  mediaOverlayBorderWidthLabel: 'سمك الإطار',
  mediaOverlayBorderColorLabel: 'لون الإطار',
  mediaOverlayShadowLabel: 'ظل الطبقة',
  mediaOverlayOpacityLabel: 'الشفافية',
  mediaOverlayPositionLabel: 'تثبيت سريع للموضع',
  mediaOverlayAlwaysVisible: 'إظهار طوال مدة الفيديو',
  mediaOverlayLoopLabel: 'تكرار تلقائي',
  mediaOverlayMuteLabel: 'كتم صوت الفيديو',
  mediaOverlayWebcamTag: 'كاميرا ويب',
  mediaOverlayImageTag: 'صورة',
  mediaOverlayVideoTag: 'فيديو',
  mediaOverlayPermissionError: 'تعذر الوصول إلى كاميرا الويب. تحقق من صلاحيات الكاميرا.',
  desktopCamPermTitle: 'إذن استخدام الكاميرا',
  desktopCamPermBody: 'يرغب Zoomix Studio في استخدام الكاميرا لإضافتها كطبقة عائمة فوق الشاشة.',
  desktopCamPermAllow: 'السماح',
  desktopCamPermDeny: 'حظر',
  mediaOverlaySnapBR: 'أسفل يمين',
  mediaOverlaySnapBL: 'أسفل يسار',
  mediaOverlaySnapTR: 'أعلى يمين',
  mediaOverlaySnapTL: 'أعلى يسار',
  mediaOverlaySnapCenter: 'وسط',
  mediaOverlaySetupHint: 'الكاميرا أو الوسائط المفعّلة هنا ستظهر فوق التسجيل وتبقى قابلة للتحريك وتغيير الشكل بعد التسجيل أيضاً.',
  mediaOverlayTrackLabel: 'طبقات الوسائط',
  splitMediaOverlayBtn: 'قص الطبقة',
  splitMediaDisabledHint: 'حرّك المؤشر داخل الطبقة للقص',
  cursorTabLabel: 'المؤشر والنقرات',
  overlayTabLabel: 'كاميرا / طبقة وسائط',

  noSegmentSelectedTitle: 'اختر فترة زوم أو أضف واحدة',
  noSegmentSelectedBody: 'انقر على كتلة زوم في الخط الزمني لتعديلها أو أضف نقطة جديدة.',
  zoomScaleLabel: 'مستوى التكبير',
  startTimeLabel: 'وقت البداية (ث)',
  endTimeLabel: 'وقت النهاية (ث)',
  transitionLabel: 'مدة الانتقال',
  easingLabel: 'منحنى السلاسة',
  easingCubic: 'تكعيبي ناعم (Smooth Cubic)',
  easingExpo: 'سينمائي (Expo)',
  easingSpring: 'مرن لطيف (Gentle Spring)',
  easingLinear: 'خطي ثابت (Linear)',
  focusPositionLabel: 'نقطة التركيز',
  focusResetCenter: 'توسيط',
  focusFollowingCursorHint: 'يتبع المؤشر (انقر لتثبيت نقطة)',
  pickOnCanvasBtn: 'تحديد وسحب على الشاشة',
  threeDMotionLabel: 'حركة ومنظور ثلاثي الأبعاد (3D)',
  threeDResetFlat: 'إعادة مسطح',
  threeDPresetFlat: 'مسطح (2D)',
  threeDPresetDynamic: 'تفاعلي مع التركيز',
  threeDPresetTiltLeft: 'إمالة لليسار',
  threeDPresetTiltRight: 'إمالة لليمين',
  threeDPresetTiltUp: 'منظور سفلي',
  threeDPresetTiltDown: 'منظور علوي',
  threeDPresetSweep: 'التفاف سينمائي',
  threeDPresetCustom: 'مخصص',
  threeDRotateXLabel: 'الميل العمودي (X)',
  threeDRotateYLabel: 'الالتفاف الأفقي (Y)',
  threeDRotateZLabel: 'تدوير الإطار (Z)',
  threeDPerspectiveLabel: 'عمق البعد (3D)',
  zoomCardScaleLabel: 'تكبير الإطار الحر (يتجاوز الحواف)',
  zoomCardOffsetXLabel: 'تحريك أفقي (يمين / يسار)',
  zoomCardOffsetYLabel: 'تحريك عمودي (فوق / تحت)',
  zoomCardOffsetReset: 'توسيط',
  whooshSoundLabel: 'صوت حركة الزوم (Whoosh)',
  whooshNone: 'بدون',
  whooshSoft: 'ناعم',
  whooshCinematic: 'سينمائي',
  whooshModern: 'تقني',
  whooshVolumeLabel: 'مستوى الصوت',
  whooshPreviewBtn: 'معاينة',
  whooshApplyAllBtn: 'تطبيق على الكل',
  whooshAddCustomBtn: 'إضافة صوت',
  whooshReplaceCustomBtn: 'تغيير',
  whooshCustomActiveLabel: 'مخصص',
  whooshRemoveCustomTitle: 'إزالة الصوت المخصص',

  aspectRatioLabel: 'أبعاد الإطار النهائي',
  aspectAuto: 'تلقائي',
  freeZoomSectionLabel: 'حجم الفيديو داخل الإطار',
  freeScaleLabel: 'التكبير والتصغير',
  freeOffsetXLabel: 'إزاحة أفقية (X)',
  freeOffsetYLabel: 'إزاحة عمودية (Y)',
  freeFillBtn: 'ملء الإطار',
  freeResetBtn: 'إعادة',
  paddingLabel: 'الهوامش الخارجية',
  radiusLabel: 'استدارة الزوايا',
  shadowLabel: 'قوة الظل',
  shadowPositionLabel: 'وضعية الظل',
  shadowPosCenter: 'وسط',
  shadowPosBottom: 'تحت',
  shadowPosTop: 'فوق',
  shadowPosRight: 'يمين',
  shadowPosLeft: 'يسار',
  shadowPosXLabel: 'يسار / يمين (X)',
  shadowPosYLabel: 'فوق / تحت (Y)',
  windowBarLabel: 'شريط نافذة علوي',
  windowBarThemeDark: 'داكن',
  windowBarThemeLight: 'فاتح',

  bgTypeLabel: 'نوع الخلفية',
  bgGradient: 'تدرج لوني',
  bgSolid: 'لون ثابت',
  bgImage: 'صورة خلفية',
  solidColorLabel: 'اختر اللون',
  uploadBgImage: 'رفع صورة خلفية',
  removeBgImage: 'إزالة الصورة',
  bgBlurLabel: 'ضبابية الخلفية',
  bgDimLabel: 'تعتيم الخلفية',
  rotateGradientTitle: 'تدوير اتجاه التدرج',

  cursorPanelTitle: 'شكل الماوس وتأثير النقر أثناء التسجيل',
  cursorPreviewTestHint: 'حرّك وانقر هنا للمعاينة',
  cursorSizeMultiplierLabel: 'حجم المؤشر',
  cursorSizeReset: 'إعادة ضبط',
  cursorStyleLabel: 'شكل المؤشر',
  cursorCatClassic: 'كلاسيكي',
  cursorCatModern: 'عصري',
  cursorCatHand: 'يد',
  cursorCatColored: 'دائري / النظام',
  clickEffectLabel: 'تأثير النقر',
  clickModeNone: 'بدون',
  clickModeDefault: 'افتراضي',
  clickModeRipple: 'تموّج',
  effectRing: 'حلقة',
  effectDiffusion: 'انتشار',
  effectSpotlight: 'بقعة ضوء',
  effectSparkle: 'وميض',
  effectFirework: 'شرارات',
  effectTarget: 'هدف',
  cursorClickSoundLabel: 'صوت نقرة الماوس',
  hideCursorIdleLabel: 'إخفاء المؤشر عند السكون',
  cursorSpotlightLabel: 'هالة تمييز دائمة حول المؤشر',
  cursorSizeLabel: 'حجم التأثير',
  cursorOpacityLabel: 'الشفافية',
  cursorSpeedLabel: 'سرعة الظهور',
  cursorModeLabel: 'سلوك المؤشر أثناء التسجيل',
  cursorModeCustom: 'تحويل الماوس تلقائياً',
  cursorModeMergeOriginal: 'إبقاء سهم النظام الأصلي',
  cursorMergeHint:
    'يُبقي سهم الويندوز/النظام الأصلي كما هو ويضيف حوله فقط الهالة وتأثيرات النقر.',
  cursorAutoTransformDesktopHint:
    'يعمل تلقائياً: عند بدء التسجيل يختفي سهم النظام ويتحول مؤشر حاسوبك فوراً إلى الشكل المختار هنا.',
  cursorAutoTransformWebHint:
    'تنبيه: أنت تسجّل الآن من نسخة المتصفح (Web/PWA)، والمتصفح يمنع إخفاء أو تبديل مؤشر النظام خارج هذه الصفحة. لتحويل الماوس تلقائياً أثناء التسجيل، شغّل نسخة سطح المكتب (Windows .exe أو macOS .dmg).',
  cursorAutoTrackedSummary: (count) =>
    `تم تسجيل حركة الماوس تلقائياً (${count} نقطة) — يمكنك تغيير شكل المؤشر أو حجمه أو تأثيراته أعلاه بحرية.`,
  cursorAutoTraceBtn: 'تتبع الماوس للفيديو المستورد',
  cursorAutoTraceSlowBtn: 'تتبع بطيء 0.5x',
  cursorAutoTraceStopBtn: 'إيقاف التتبع',
  cursorManualTraceBtn: 'تحديد يدوي (نقطة بنقطة)',
  cursorHowToTitle: 'فيديو مستورد بدون مسار ماوس',
  cursorHowToBody:
    'الفيديوهات المسجلة داخل Zoomix Desktop تحفظ مسار الماوس تلقائياً. للملفات الخارجية المستوردة فقط، يمكنك تسجيل حركة الماوس أثناء التشغيل لإضافة تأثيرات المؤشر.',

  exportModalTitle: 'تصدير الفيديو النهائي',
  exportResolutionLabel: 'دقة التصدير',
  exportResolutionSource: 'الأصل (1:1)',
  exportFpsLabel: 'معدل الإطارات (CFR)',
  exportFormatLabel: 'صيغة الترميز',
  exportQualityLabel: 'جودة الضغط',
  exportQualityMedium: 'متوسطة',
  exportQualityGood: 'عالية',
  exportQualityExcellent: 'ممتازة',
  exportCodecUnsupportedTag: 'غير مدعوم على هذا الجهاز',
  exportBrowserSupportWarning: 'بعض صيغ MP4 غير مدعومة على هذا الجهاز؛ تم اختيار أفضل صيغة متاحة.',
  exportAudioMissingWarning: 'الفيديو بدون مسار صوتي؛ سيتم تصدير الصورة فقط.',
  exportSaveFolderLabel: 'مجلد حفظ الفيديو',
  exportSaveFolderAutoAsk: 'سيُطلب منك تحديد مجلد الحفظ عند بدء التصدير وحفظه افتراضياً',
  exportSaveFolderDefaultHint: 'يُستخدم هذا المسار تلقائياً في عمليات التصدير القادمة',
  chooseExportFolderBtn: 'اختيار مجلد',
  changeExportFolderBtn: 'تغيير المسار',
  openFileLocationBtn: 'فتح موقع الملف',
  downloadCopyBtn: 'حفظ نسخة إضافية',
  exportSavedPathLabel: 'تم الحفظ في:',
  startExportBtn: 'بدء التصدير',
  cancelExportBtn: 'إلغاء التصدير',
  exportingProgress: (pct) => `جاري تصيير الإطارات... ${pct}%`,
  exportTimeRemaining: (secs) => `الوقت المتبقي تقريباً: ${secs} ثانية`,
  exportCompleteTitle: 'تم تصدير الفيديو وحفظه بنجاح',
  downloadAgainBtn: 'تحميل الملف مرة أخرى',
  closeBtn: 'إغلاق',
  exportFailedError: 'تعذر إكمال التصدير بهذه الإعدادات. جرّب MP4 · H.264 أو خفّض الدقة.',

  savedProjectsTitle: 'المشاريع المحفوظة',
  savedProjectsEmpty: 'لا توجد مشاريع محفوظة بعد.',
  openProjectBtn: 'مواصلة العمل',
  deleteProjectBtn: 'حذف',
  confirmDeleteBtn: 'تأكيد الحذف',
  cancelDeleteBtn: 'تراجع',
  saveModalTitle: 'حفظ المشروع',
  projectNameLabel: 'اسم المشروع',
  saveProjectBtn: 'حفظ المشروع',
  saveAsNewBtn: 'حفظ كنسخة جديدة',
  projectSavedNotice: 'تم حفظ المشروع بنجاح.',
  projectLoadError: 'تعذر استرجاع ملفات هذا المشروع.',
  zoomsCountLabel: (count) => `${count} زوم`,

  activateFullBtn: 'تفعيل النسخة الكاملة',
  proBadge: 'Pro',
  trialBadge: 'تجريبي',
  licenseModalTitle: 'تفعيل Zoomix Studio Pro',
  licenseFeatureNotice: (feature) =>
    `ميزة (${feature}) متاحة في النسخة الكاملة فقط. أدخل مفتاح التفعيل لفتحها فوراً.`,
  licenseInputLabel: 'مفتاح التفعيل',
  licensePlaceholder: 'أدخل مفتاح التفعيل هنا',
  licenseActivateBtn: 'تفعيل الآن',
  licenseActivatingBtn: 'جاري التحقق عبر الخادم...',
  licenseHardwareIdLabel: 'معرّف هذا الجهاز (Hardware ID)',
  licenseInvalidError: 'مفتاح التفعيل غير صحيح. تأكد من إدخال المفتاح بشكل صحيح.',
  licenseNotFoundError: 'هذا المفتاح غير مسجّل في قاعدة البيانات أو غير صالح.',
  licenseBoundOtherDeviceError:
    'تم تفعيل هذا المفتاح مسبقاً على جهاز آخر. كل مفتاح مخصص لجهاز واحد فقط.',
  licenseRevokedError: 'تم إيقاف هذا المفتاح من قِبل الإدارة.',
  licenseNetworkError:
    'تعذر الاتصال بخادم التفعيل (Firestore). تأكد من اتصالك بالإنترنت عند التفعيل لأول مرة.',
  licenseSuccessTitle: 'تم تفعيل النسخة الكاملة بنجاح',
  licenseSuccessBody:
    'تم فتح جميع الجودات العالية، 60 و 120 FPS، المدة غير المحدودة، وإزالة العلامة المائية.',
  licenseActiveKeyLabel: 'المفتاح المفعّل',
  licenseOfflineNote:
    'يُربط المفتاح بمعرّف هذا الجهاز تلقائياً عبر Firestore عند التفعيل الأول، ويعمل بعدها على هذا الجهاز فقط.',
  proBenefits: [
    'تصدير بدون علامة مائية نهائياً',
    'مدة تسجيل وتصدير مفتوحة بدون حد 60 ثانية',
    'جودة عالية (جيد / ممتاز · 1080p / 4K)',
    'معدلات إطارات فائقة السلاسة (60 و 120 FPS)',
  ],
  trialRecordingLimitHint: 'الوضع المجاني: الحد الأقصى للتسجيل دقيقة واحدة (01:00)',
  trialImportLimitHint: 'الوضع المجاني: الحد الأقصى لاستيراد الفيديو دقيقة واحدة (01:00)',
  importDurationLimitNotice:
    'في النسخة المجانية لا يمكن استيراد فيديو أطول من دقيقة واحدة (01:00). فعّل النسخة الكاملة لاستيراد أي مدة.',
  uploadDurationProFeature: 'استيراد فيديوهات أطول من دقيقة واحدة',
  recordingLimitReachedNotice:
    'تم إيقاف التسجيل عند 60 ثانية (الحد الأقصى في الوضع المجاني). فعّل النسخة الكاملة للتسجيل المفتوح.',
  exportTrialLimitNotice:
    'الوضع المجاني يصدّر أول 60 ثانية فقط من الفيديو. فعّل النسخة الكاملة للتصدير الكامل.',
  exportWatermarkNote: 'الوضع المجاني يضيف علامة مائية خفيفة «Zoomix Studio» في زاوية الفيديو.',
  exportFullDurationFeature: 'تصدير المدة الكاملة بدون علامة مائية',
  langRestartRequiredNotice: 'تم تحديث اللغة — أعد تشغيل التطبيق لتطبيقها على نافذة اختيار الشاشة.',
};

const en: Translations = {
  brandName: 'Zoomix Studio',
  navSource: 'Projects & Source',
  navSaveProject: 'Save Project',
  navStyle: 'Reset Style',
  langSwitch: 'العربية',
  themeLightLabel: 'Light',
  themeDarkLabel: 'Dark',
  switchToLightTheme: 'Switch to Light Theme',
  switchToDarkTheme: 'Switch to Dark Theme',
  exportCta: 'Export Video',

  heroTitle: 'Create Screen Tutorials with Smooth Studio Zoom',
  recordScreenBtn: 'Record Screen',
  uploadCardTitle: 'Import Video',
  uploadDropLabel: 'Choose or drag a video file here',
  loadSampleBtn: 'Load Interactive Sample',
  generatingSample: 'Preparing sample walkthrough...',
  dropHint: 'MP4 · WebM · MOV',

  recorderTitle: 'Screen Capture Setup',
  systemAudioLabel: 'Include system or tab audio',
  micAudioLabel: 'Include microphone audio',
  fpsLabel: 'Frame rate',
  recordingQualityLabel: 'Recording resolution',
  qualityMediumLabel: '720p',
  qualityGoodLabel: '1080p',
  qualityExcellentLabel: '4K',
  qualityMediumHint: '720p HD · Clear & compact size',
  qualityGoodHint: '1080p Full HD · High clarity',
  qualityExcellentHint: '4K · Full native original resolution',
  startRecordingBtn: 'Start Recording',
  stopRecordingBtn: 'Finish & Edit',
  pauseRecordingBtn: 'Pause',
  resumeRecordingBtn: 'Resume',
  cancelBtn: 'Cancel',
  recordingLive: 'Recording live',
  recordingPaused: 'Recording paused',
  countdownLabel: 'Starting in',
  browserNoScreenCapture:
    'Screen capture is unavailable in this environment. Upload a local video or load the sample.',
  systemAudioMissingNotice:
    'System audio track was not shared; recording continued without system audio.',
  micDeniedNotice: 'Microphone access was denied. Continuing without mic audio.',
  screenDeniedNotice: 'Screen sharing was cancelled.',
  iframeBlockedNotice:
    'Embedded preview blocks screen capture. Open in a standalone tab or upload a video.',
  openInNewTabBtn: 'Open in New Tab',
  fileDecodeError: 'Could not decode this video format. Try MP4 or WebM.',
  capturePickerTitle: 'Choose what to share',
  captureFilterAll: 'All',
  captureFilterWindows: 'App Windows',
  captureFilterScreens: 'Screens',
  captureTabFullScreen: 'Full Screen',
  captureTabWindow: 'Window',
  captureStartSharingBtn: 'Start Sharing',
  captureSystemAudioToggle: 'Include system audio',
  captureLoadingSources: 'Scanning available screens and windows...',
  captureSourceScreenLabel: 'Full Screen',
  captureSourceWindowLabel: 'App Window',
  capturePickerEmpty: 'No screens or application windows detected.',
  captureRefreshBtn: 'Refresh',
  includeWindowPopupsLabel: 'Show popups & menus (Window mode)',
  includeWindowPopupsHint: 'Capture floating menus & dialogs over the window',

  playLabel: 'Play',
  pauseLabel: 'Pause',
  addZoomHere: 'Zoom',
  pickFocusPoint: 'Pick Focus Point',
  pickingFocusHint: 'Click or drag on the preview to aim zoom (Enter to finish)',
  traceCursorBtn: 'Trace Cursor Live',
  tracingCursorHint: 'Play or click/drag to record cursor path (Esc to exit)',
  followCursorInZoomLabel: 'Zoom lens follows cursor track',
  followCursorToolbarBtn: 'Follow Cursor',
  clearCursorTrackBtn: 'Clear Track',
  cursorTrackPointsCount: (count) => `${count} tracked points`,
  speedLabel: 'Speed',
  mutePreview: 'Mute',
  unmutePreview: 'Unmute',
  sourceMeta: (w, h, origin) => `${w} × ${h} · ${origin}`,
  originRecorded: 'Screen Recording',
  originUploaded: 'Uploaded Video',
  originSample: 'Sample Walkthrough',

  timelineTitle: 'Zoom Timeline',
  zoomTrackLabel: 'Zoom Keyframes',
  noZoomSegmentsHint: 'No zoom segments yet. Click "Zoom" to add one.',
  segmentLabel: (index, scale) => `Zoom ${index} · ${scale}x`,
  deleteSegment: 'Delete',
  duplicateSegment: 'Duplicate',
  autoGenerateZooms: 'Auto-Zoom',
  undoBtn: 'Undo (Ctrl+Z)',
  redoBtn: 'Redo (Ctrl+Y)',

  tabZoom: 'Zoom',
  tabEffects: 'Effects',
  tabOverlay: 'Overlay',
  tabAudio: 'Audio',
  tabFrame: 'Frame',
  tabBackground: 'Bg',
  tabCursor: 'Cursor',

  fullscreenPreviewBtn: 'Fullscreen',
  exitFullscreenBtn: 'Exit Fullscreen',
  shortcutsBtn: 'Shortcuts',
  shortcutsModalTitle: 'Customizable Quick Shortcuts',
  shortcutsModalSubtitle: 'Click any shortcut badge then press a new key to rebind it',
  shortcutsResetBtn: 'Reset Defaults',
  shortcutsPressKeyHint: 'Press a key...',
  shortcutActionLabels: {
    playPause: 'Play / Pause',
    splitClip: 'Split Clip at Playhead',
    addZoom: 'Quick Add Zoom',
    prevFrame: 'Step Previous Frame',
    nextFrame: 'Step Next Frame',
    toggleMute: 'Toggle Mute',
    toggleFullscreen: 'Fullscreen Preview',
  },

  calloutTrackLabel: 'Callouts',
  addCalloutTextBtn: 'Text',
  addCalloutArrowBtn: 'Arrow',
  addCalloutBoxBtn: 'Highlight Box',
  calloutTextTag: 'Text Label',
  calloutArrowTag: 'Pointer Arrow',
  calloutBoxTag: 'Highlight Box',
  calloutTextLabel: 'Label Text',
  calloutFontSizeLabel: 'Font Size',
  calloutTextColorLabel: 'Element Color',
  calloutBgColorLabel: 'Backdrop Color',
  calloutBgOpacityLabel: 'Backdrop Opacity',
  calloutStrokeWidthLabel: 'Stroke Width',
  calloutRadiusLabel: 'Corner Radius',
  calloutDragHint: 'Drag directly on the canvas to position',
  calloutArrowHint: 'Drag arrow tail or arrowhead directly on the canvas',

  audioSectionTitle: 'Advanced Audio Controls',
  audioSourceVolumeLabel: 'Original Audio Volume',
  audioFadeInLabel: 'Audio Fade In',
  audioFadeOutLabel: 'Audio Fade Out',
  audioBgmTitle: 'Background Music Track',
  audioBgmUploadBtn: 'Upload Background Music',
  audioBgmReplaceBtn: 'Replace Track',
  audioBgmRemoveBtn: 'Remove',
  audioBgmVolumeLabel: 'Music Volume',
  audioBgmReplaceOriginalLabel: 'Replace Original Audio Completely',
  audioBgmLoopLabel: 'Loop Background Music',
  audioNoTrackNotice: 'Source clip has no audio track; you can still add background music below.',

  zoomTransitionTitle: 'Zoomix Cut & Edge Transitions',
  zoomTransitionIntroLabel: 'Opening Video Transition',
  zoomTransitionSeamLabel: (index) => `Cut Seam #${index} Transition`,
  zoomTransitionOutroLabel: 'Closing Video Transition',
  zoomTransitionDurationLabel: 'Transition Duration',
  zoomTransitionNone: 'None',
  zoomTransitionInPunch: 'Zoom-In Punch',
  zoomTransitionOutReveal: 'Zoom-Out Reveal',
  zoomTransitionWhipPan: 'Zoom Whip Pan',
  zoomTransitionTiltSpin: '3D Tilt Zoom Spin',
  zoomTransitionPortalBlur: 'Zoom Portal Blur',
  zoomTransitionClearBtn: 'Remove Transition',
  addTransitionBtn: 'Transition',

  timelineZoomLabel: 'Timeline Zoom',
  splitClipBtn: 'Split',
  splitClipDisabledHint: 'Move playhead inside clip to split',
  deleteClipBtn: 'Delete Selected Clip',
  clipTrackLabel: 'Clips',
  addSpotlightBtn: 'Spotlight',
  addBlurBtn: 'Blur',
  spotlightTrackLabel: 'Spotlight',
  blurTrackLabel: 'Blur',
  spotlightSegmentLabel: (index) => `Spotlight ${index}`,
  blurSegmentLabel: (index) => `Blur ${index}`,

  noEffectSelectedTitle: 'Select or add Spotlight / Blur',
  noEffectSelectedBody:
    'Click the Spotlight or Blur icon above the timeline, then drag and resize it directly on the screen with your mouse.',
  effectShapeLabel: 'Shape (Draggable & Resizable on Screen)',
  shapeCircle: 'Circle',
  shapeSquare: 'Square',
  shapeRectangle: 'Rectangle',
  blurTargetLabel: 'Blur Area',
  blurTargetInside: 'Inside Shape',
  blurTargetOutside: 'Outside Shape',
  spotlightIntensityLabel: 'Surround Dimming',
  blurIntensityLabel: 'Blur Strength',
  effectFeatherLabel: 'Edge Softness',
  effectRadiusLabel: 'Corner Radius',
  effectFadeLabel: 'Fade Duration',
  onCanvasDragHint: 'Drag shape to move or drag handles to resize with mouse',

  mediaOverlayTitle: 'Webcam / Image / Video Overlay',
  mediaOverlaySubtitle: 'Place a live webcam, logo image, or video anywhere over your screen',
  mediaOverlayEnableLabel: 'Include Webcam / Media Overlay in capture',
  mediaOverlayAddWebcam: 'Webcam',
  mediaOverlayAddImage: 'Image',
  mediaOverlayAddVideo: 'Video',
  mediaOverlayEmptyTitle: 'No media overlays yet',
  mediaOverlayEmptyBody: 'Add a webcam, image, or video as a floating overlay on your screen.',
  mediaOverlayDragHint: 'Drag directly on preview or resize from corners',
  mediaOverlayLayersLabel: 'Overlay Layers',
  mediaOverlayCameraLabel: 'Camera Device',
  mediaOverlayDefaultCamera: 'Default Camera',
  mediaOverlayStopCam: 'Stop Camera',
  mediaOverlayStartCam: 'Start Camera',
  mediaOverlayMirrorLabel: 'Mirror Horizontally',
  mediaOverlaySizeLabel: 'Overlay Size',
  mediaOverlayRadiusLabel: 'Corner Radius',
  mediaOverlayBorderWidthLabel: 'Border Width',
  mediaOverlayBorderColorLabel: 'Border Color',
  mediaOverlayShadowLabel: 'Drop Shadow',
  mediaOverlayOpacityLabel: 'Opacity',
  mediaOverlayPositionLabel: 'Quick Snap Position',
  mediaOverlayAlwaysVisible: 'Show for entire video',
  mediaOverlayLoopLabel: 'Loop Video',
  mediaOverlayMuteLabel: 'Mute Video Audio',
  mediaOverlayWebcamTag: 'Webcam',
  mediaOverlayImageTag: 'Image',
  mediaOverlayVideoTag: 'Video',
  mediaOverlayPermissionError: 'Could not access webcam. Please check camera permissions.',
  desktopCamPermTitle: 'Camera Access Request',
  desktopCamPermBody: 'Zoomix Studio wants to use your camera as a floating overlay on your screen.',
  desktopCamPermAllow: 'Allow',
  desktopCamPermDeny: 'Block',
  mediaOverlaySnapBR: 'Bottom Right',
  mediaOverlaySnapBL: 'Bottom Left',
  mediaOverlaySnapTR: 'Top Right',
  mediaOverlaySnapTL: 'Top Left',
  mediaOverlaySnapCenter: 'Center',
  mediaOverlaySetupHint: 'Enabled webcam or media appears live over your setup and stays editable as a flexible layer after capture.',
  mediaOverlayTrackLabel: 'Media Layers',
  splitMediaOverlayBtn: 'Split Overlay',
  splitMediaDisabledHint: 'Move playhead inside overlay to split',
  cursorTabLabel: 'Cursor & Clicks',
  overlayTabLabel: 'Webcam / Overlay',

  noSegmentSelectedTitle: 'Select or add a zoom segment',
  noSegmentSelectedBody: 'Click a zoom block on the timeline to edit it, or add a new one.',
  zoomScaleLabel: 'Zoom Magnification',
  startTimeLabel: 'Start Time (s)',
  endTimeLabel: 'End Time (s)',
  transitionLabel: 'Transition Duration',
  easingLabel: 'Easing Curve',
  easingCubic: 'Smooth Cubic',
  easingExpo: 'Cinematic Expo',
  easingSpring: 'Gentle Spring',
  easingLinear: 'Constant Linear',
  focusPositionLabel: 'Focus Target',
  focusResetCenter: 'Center',
  focusFollowingCursorHint: 'Following cursor (click to pin point)',
  pickOnCanvasBtn: 'Click & Drag on Preview',
  threeDMotionLabel: '3D Perspective Motion',
  threeDResetFlat: 'Flat 2D',
  threeDPresetFlat: 'Flat (2D)',
  threeDPresetDynamic: 'Focus Reactive',
  threeDPresetTiltLeft: 'Tilt Left',
  threeDPresetTiltRight: 'Tilt Right',
  threeDPresetTiltUp: 'Tilt Up',
  threeDPresetTiltDown: 'Tilt Down',
  threeDPresetSweep: 'Cinematic Sweep',
  threeDPresetCustom: 'Custom',
  threeDRotateXLabel: 'Vertical Pitch (X)',
  threeDRotateYLabel: 'Horizontal Yaw (Y)',
  threeDRotateZLabel: 'Frame Roll (Z)',
  threeDPerspectiveLabel: '3D Depth',
  zoomCardScaleLabel: 'Free Card Scale (Edge Overflow)',
  zoomCardOffsetXLabel: 'Move Left / Right',
  zoomCardOffsetYLabel: 'Move Up / Down',
  zoomCardOffsetReset: 'Center',
  whooshSoundLabel: 'Zoom Whoosh Sound',
  whooshNone: 'None',
  whooshSoft: 'Soft',
  whooshCinematic: 'Cinematic',
  whooshModern: 'Modern',
  whooshVolumeLabel: 'Volume',
  whooshPreviewBtn: 'Preview',
  whooshApplyAllBtn: 'Apply to all',
  whooshAddCustomBtn: 'Add sound',
  whooshReplaceCustomBtn: 'Replace',
  whooshCustomActiveLabel: 'Custom',
  whooshRemoveCustomTitle: 'Remove custom sound',

  aspectRatioLabel: 'Output Aspect Ratio',
  aspectAuto: 'Auto',
  freeZoomSectionLabel: 'Video Scale Inside Frame',
  freeScaleLabel: 'Zoom In / Out',
  freeOffsetXLabel: 'Pan X',
  freeOffsetYLabel: 'Pan Y',
  freeFillBtn: 'Fill Frame',
  freeResetBtn: 'Reset',
  paddingLabel: 'Outer Margin',
  radiusLabel: 'Corner Radius',
  shadowLabel: 'Shadow Depth',
  shadowPositionLabel: 'Shadow Position',
  shadowPosCenter: 'Center',
  shadowPosBottom: 'Bottom',
  shadowPosTop: 'Top',
  shadowPosRight: 'Right',
  shadowPosLeft: 'Left',
  shadowPosXLabel: 'Left / Right (X)',
  shadowPosYLabel: 'Top / Bottom (Y)',
  windowBarLabel: 'Window Header Bar',
  windowBarThemeDark: 'Dark',
  windowBarThemeLight: 'Light',

  bgTypeLabel: 'Background Style',
  bgGradient: 'Gradient',
  bgSolid: 'Solid Color',
  bgImage: 'Custom Image',
  solidColorLabel: 'Pick Color',
  uploadBgImage: 'Upload Background Image',
  removeBgImage: 'Remove Image',
  bgBlurLabel: 'Background Blur',
  bgDimLabel: 'Dim Overlay',
  rotateGradientTitle: 'Rotate gradient direction',

  cursorPanelTitle: 'Cursor & Click Effects During Capture',
  cursorPreviewTestHint: 'Move & click here to preview',
  cursorSizeMultiplierLabel: 'Cursor Size',
  cursorSizeReset: 'Reset',
  cursorStyleLabel: 'Cursor Style',
  cursorCatClassic: 'Classic',
  cursorCatModern: 'Modern',
  cursorCatHand: 'Pointer',
  cursorCatColored: 'Dot / OS',
  clickEffectLabel: 'Click Effect',
  clickModeNone: 'None',
  clickModeDefault: 'Default',
  clickModeRipple: 'Ripple',
  effectRing: 'Ring',
  effectDiffusion: 'Diffusion',
  effectSpotlight: 'Spotlight',
  effectSparkle: 'Sparkle',
  effectFirework: 'Firework',
  effectTarget: 'Target',
  cursorClickSoundLabel: 'Cursor Click Sound',
  hideCursorIdleLabel: 'Hide Cursor When Idle',
  cursorSpotlightLabel: 'Persistent halo around cursor',
  cursorSizeLabel: 'Size',
  cursorOpacityLabel: 'Opacity',
  cursorSpeedLabel: 'Speed',
  cursorModeLabel: 'Cursor Behavior During Capture',
  cursorModeCustom: 'Auto-Transform Cursor',
  cursorModeMergeOriginal: 'Keep OS Cursor',
  cursorMergeHint:
    'Keeps your native OS pointer visible and renders only the halo, click ripples, and click sound.',
  cursorAutoTransformDesktopHint:
    'Automatic switch: once recording starts, your OS pointer automatically turns into the selected style everywhere.',
  cursorAutoTransformWebHint:
    'Browsers restrict changing the OS cursor outside the tab; run Zoomix Studio Desktop (Windows .exe or macOS .dmg) for automatic global cursor transformation.',
  cursorAutoTrackedSummary: (count) =>
    `Cursor path recorded automatically (${count} points) — adjust cursor style, size, or click effects above anytime.`,
  cursorAutoTraceBtn: 'Track Cursor for Imported Video',
  cursorAutoTraceSlowBtn: 'Slow 0.5x Trace',
  cursorAutoTraceStopBtn: 'Stop Tracing',
  cursorManualTraceBtn: 'Manual Point-by-Point',
  cursorHowToTitle: 'Imported Video Without Cursor Data',
  cursorHowToBody:
    'Screen recordings captured in Zoomix Desktop record the cursor automatically. For external imported files, you can optionally trace the cursor during playback.',

  exportModalTitle: 'Export Final Video',
  exportResolutionLabel: 'Export Resolution',
  exportResolutionSource: 'Source (1:1)',
  exportFpsLabel: 'Frame Rate (CFR)',
  exportFormatLabel: 'Container & Codec',
  exportQualityLabel: 'Encoding Quality',
  exportQualityMedium: 'Medium',
  exportQualityGood: 'High',
  exportQualityExcellent: 'Excellent',
  exportCodecUnsupportedTag: 'Unsupported on this device',
  exportBrowserSupportWarning: 'Selected MP4 encoder is unavailable on this hardware; switched to best supported option.',
  exportAudioMissingWarning: 'No audio track detected; exporting video only.',
  exportSaveFolderLabel: 'Save Folder',
  exportSaveFolderAutoAsk: 'You will pick a save folder on export and it becomes your default',
  exportSaveFolderDefaultHint: 'Saved automatically as your default folder for future exports',
  chooseExportFolderBtn: 'Choose Folder',
  changeExportFolderBtn: 'Change',
  openFileLocationBtn: 'Open File Location',
  downloadCopyBtn: 'Save Copy',
  exportSavedPathLabel: 'Saved to:',
  startExportBtn: 'Start Export',
  cancelExportBtn: 'Cancel Export',
  exportingProgress: (pct) => `Rendering frames... ${pct}%`,
  exportTimeRemaining: (secs) => `Estimated remaining: ${secs}s`,
  exportCompleteTitle: 'Video exported and saved',
  downloadAgainBtn: 'Download Again',
  closeBtn: 'Close',
  exportFailedError: 'Export failed with current encoder settings. Try MP4 · H.264 or 1080p.',

  savedProjectsTitle: 'Saved Projects',
  savedProjectsEmpty: 'No saved projects yet.',
  openProjectBtn: 'Resume Editing',
  deleteProjectBtn: 'Delete',
  confirmDeleteBtn: 'Confirm',
  cancelDeleteBtn: 'Cancel',
  saveModalTitle: 'Save Project',
  projectNameLabel: 'Project Name',
  saveProjectBtn: 'Save Project',
  saveAsNewBtn: 'Save as New Copy',
  projectSavedNotice: 'Project saved.',
  projectLoadError: 'Failed to load project media.',
  zoomsCountLabel: (count) => `${count} zooms`,

  activateFullBtn: 'Activate Full Version',
  proBadge: 'Pro',
  trialBadge: 'Trial',
  licenseModalTitle: 'Activate Zoomix Studio Pro',
  licenseFeatureNotice: (feature) =>
    `(${feature}) is available in the Full Pro Version. Enter your license key to unlock it immediately.`,
  licenseInputLabel: 'License Key',
  licensePlaceholder: 'Enter your license key here',
  licenseActivateBtn: 'Activate Now',
  licenseActivatingBtn: 'Verifying with server...',
  licenseHardwareIdLabel: 'Device Hardware ID',
  licenseInvalidError: 'Invalid license key. Please check your key and try again.',
  licenseNotFoundError: 'This license key was not found in the database.',
  licenseBoundOtherDeviceError:
    'This license key is already bound to another device. Each key works on one device only.',
  licenseRevokedError: 'This license key has been revoked.',
  licenseNetworkError:
    'Could not reach the activation server. Please check your internet connection for first-time activation.',
  licenseSuccessTitle: 'Full Pro Version Activated',
  licenseSuccessBody:
    'All high resolutions, 60 & 120 FPS, unlimited duration, and watermark-free exports are now unlocked.',
  licenseActiveKeyLabel: 'Activated Key',
  licenseOfflineNote:
    'Bound automatically to this device Hardware ID via Firestore on first activation; locked to this machine.',
  proBenefits: [
    'Watermark-free video exports',
    'Unlimited recording & export length (no 60s cap)',
    'High quality (Good / Excellent · 1080p / 4K)',
    'Ultra-smooth 60 & 120 FPS frame rates',
  ],
  trialRecordingLimitHint: 'Free trial limit: 1 minute max (01:00)',
  trialImportLimitHint: 'Free plan: 1 minute max video import (01:00)',
  importDurationLimitNotice:
    'Free plan supports importing videos up to 1 minute (01:00). Activate Pro to import longer videos.',
  uploadDurationProFeature: 'Import videos longer than 1 minute',
  recordingLimitReachedNotice:
    'Recording stopped at 60 seconds (Free trial limit). Activate Full Version for unlimited recording.',
  exportTrialLimitNotice:
    'Free trial exports up to 60 seconds. Activate Full Version to export the full duration.',
  exportWatermarkNote: 'Free trial adds a subtle "Zoomix Studio" corner watermark on export.',
  exportFullDurationFeature: 'Full-length export without watermark',
  langRestartRequiredNotice: 'Language updated — restart the app to apply it to the system screen picker.',
};

export const translations: Record<Language, Translations> = { ar, en };
