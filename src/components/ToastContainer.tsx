import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { StudioNotification } from '../types/studio';

interface ToastContainerProps {
  notifications: StudioNotification[];
  closeLabel: string;
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  notifications,
  closeLabel,
  onDismiss,
}) => {
  if (notifications.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed top-16 start-4 sm:start-5 z-[80] flex flex-col items-start gap-2 pointer-events-none max-w-[min(360px,calc(100vw-2rem))]"
    >
      {notifications.map((n) => {
        const toneClasses =
          n.tone === 'success'
            ? {
                border: 'border-[#16A34A]/35 dark:border-[#4ADE80]/35',
                iconWrap: 'bg-[#16A34A]/12 text-[#15803D] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]',
                Icon: CheckCircle2,
              }
            : n.tone === 'error'
            ? {
                border: 'border-[#DC2626]/35 dark:border-[#F87171]/35',
                iconWrap: 'bg-[#DC2626]/12 text-[#B91C1C] dark:bg-[#F87171]/15 dark:text-[#FCA5A5]',
                Icon: AlertCircle,
              }
            : n.tone === 'warning'
            ? {
                border: 'border-[#D97706]/35 dark:border-[#FBBF24]/35',
                iconWrap: 'bg-[#D97706]/12 text-[#B45309] dark:bg-[#FBBF24]/15 dark:text-[#FCD34D]',
                Icon: AlertTriangle,
              }
            : {
                border: 'border-[#4F6EF7]/35 dark:border-[#60A5FA]/35',
                iconWrap: 'bg-[#4F6EF7]/12 text-[#3B5BDB] dark:bg-[#60A5FA]/15 dark:text-[#93C5FD]',
                Icon: Info,
              };

        const ToneIcon = toneClasses.Icon;

        return (
          <div
            key={n.id}
            role="status"
            className={`pointer-events-auto toast-enter w-fit max-w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F7F5F0]/95 dark:bg-[#161D2E]/95 backdrop-blur-md border ${toneClasses.border} shadow-lg`}
          >
            <span
              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${toneClasses.iconWrap}`}
            >
              <ToneIcon className="w-3.5 h-3.5" />
            </span>

            <span className="text-xs font-medium leading-snug text-[#1A1C20] dark:text-[#F1F3F8]">
              {n.message}
            </span>

            <button
              type="button"
              onClick={() => onDismiss(n.id)}
              aria-label={closeLabel}
              title={closeLabel}
              className="shrink-0 p-1 rounded-md text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#232D45] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
