import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { ShortcutActionId, ShortcutMap } from '../types/studio';
import { DEFAULT_SHORTCUTS, formatShortcutCode } from '../utils/presets';

interface ShortcutsModalProps {
  t: Translations;
  shortcuts: ShortcutMap;
  onUpdateShortcuts: (next: ShortcutMap) => void;
  onClose: () => void;
}

const ACTION_ORDER: ShortcutActionId[] = [
  'playPause',
  'splitClip',
  'addZoom',
  'prevFrame',
  'nextFrame',
  'toggleMute',
  'toggleFullscreen',
];

const IGNORED_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'CapsLock',
  'Tab',
]);

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  t,
  shortcuts,
  onUpdateShortcuts,
  onClose,
}) => {
  const [listeningAction, setListeningAction] = useState<ShortcutActionId | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (listeningAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          setListeningAction(null);
          return;
        }
        if (IGNORED_CODES.has(e.code)) return;

        const next: ShortcutMap = { ...shortcuts };
        // Swap if another action already used this key so shortcuts never collide silently
        for (const key of ACTION_ORDER) {
          if (key !== listeningAction && next[key] === e.code) {
            next[key] = shortcuts[listeningAction];
          }
        }
        next[listeningAction] = e.code;
        onUpdateShortcuts(next);
        setListeningAction(null);
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningAction, shortcuts, onUpdateShortcuts, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#F7F5F0] border border-[#D3CDC1] dark:bg-[#0E1118] dark:border-[#222733] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#DDD8CE] dark:border-[#222733]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#4F6EF7]/15 text-[#3B5BDB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                {t.shortcutsModalTitle}
              </h2>
              <p className="text-[11px] text-[#5F6570] dark:text-[#8E98B0] truncate">
                {t.shortcutsModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 rounded-lg text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#8E98B0] dark:hover:text-white dark:hover:bg-[#1B202C] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-2 max-h-[65vh] overflow-y-auto">
          {ACTION_ORDER.map((actionId) => {
            const isListening = listeningAction === actionId;
            return (
              <div
                key={actionId}
                className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#141822] dark:border-[#222733]"
              >
                <span className="text-xs font-medium text-[#1A1C20] dark:text-[#E2E8F0]">
                  {t.shortcutActionLabels[actionId]}
                </span>
                <button
                  type="button"
                  onClick={() => setListeningAction(isListening ? null : actionId)}
                  dir="ltr"
                  className={`min-w-[84px] px-3 py-1 rounded-lg text-xs font-mono-tabular font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    isListening
                      ? 'bg-[#4F6EF7] text-white border-[#4F6EF7] animate-pulse'
                      : 'bg-[#F7F5F0] hover:bg-white text-[#1A1C20] border-[#C9C3B8] dark:bg-[#0B0D12] dark:hover:bg-[#1A2030] dark:text-[#F1F3F8] dark:border-[#2C3448]'
                  }`}
                >
                  {isListening ? t.shortcutsPressKeyHint : formatShortcutCode(shortcuts[actionId])}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-[#DDD8CE] bg-[#EAE6DD]/70 dark:border-[#222733] dark:bg-[#0B0D12]/60">
          <button
            type="button"
            onClick={() => {
              setListeningAction(null);
              onUpdateShortcuts({ ...DEFAULT_SHORTCUTS });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#333740] hover:text-[#1A1C20] bg-[#F7F5F0] hover:bg-white border border-[#D3CDC1] dark:text-[#CBD5E1] dark:hover:text-white dark:bg-[#161B26] dark:hover:bg-[#1E2534] dark:border-[#252B3B] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.shortcutsResetBtn}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] transition-colors cursor-pointer"
          >
            {t.closeBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
