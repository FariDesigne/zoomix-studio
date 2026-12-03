import React, { useState } from 'react';
import { FolderOpen, Play, Trash2 } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Language, SavedProjectSummary } from '../types/studio';

interface SavedProjectsShelfProps {
  t: Translations;
  lang: Language;
  projects: SavedProjectSummary[];
  activeProjectId: string | null;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(ts: number, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const SavedProjectsShelf: React.FC<SavedProjectsShelfProps> = ({
  t,
  lang,
  projects,
  activeProjectId,
  onOpenProject,
  onDeleteProject,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <section className="mt-5 pt-4 border-t border-[#DDD8CE] dark:border-[#242D44]">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 text-[#1A1C20] dark:text-[#F1F3F8]">
          <FolderOpen className="w-4 h-4 text-[#4F6EF7]" />
          <h2 className="text-sm font-semibold">{t.savedProjectsTitle}</h2>
          <span className="text-xs text-[#646973] dark:text-[#7E889F]">·</span>
          <span className="text-xs font-mono-tabular text-[#646973] dark:text-[#7E889F]">
            {projects.length}
          </span>
        </div>
      </div>

      {projects.length === 0 ? (
        <p className="text-xs text-[#646973] dark:text-[#7E889F] leading-relaxed">
          {t.savedProjectsEmpty}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((proj) => {
            const isConfirming = confirmDeleteId === proj.id;
            const isCurrent = proj.id === activeProjectId;

            return (
              <div
                key={proj.id}
                className={`bg-[#F7F5F0] dark:bg-[#141A29] border rounded-xl overflow-hidden flex flex-col justify-between transition-colors shadow-xs ${
                  isCurrent
                    ? 'border-[#4F6EF7]'
                    : 'border-[#DDD8CE] hover:border-[#C2BBB0] dark:border-[#2E3A56] dark:hover:border-[#405075]'
                }`}
              >
                {/* Thumbnail Preview */}
                <button
                  type="button"
                  onClick={() => onOpenProject(proj.id)}
                  className="relative aspect-video w-full bg-[#E8E4DB] dark:bg-[#080A10] overflow-hidden text-start group cursor-pointer"
                >
                  {proj.thumbnailDataUrl ? (
                    <img
                      src={proj.thumbnailDataUrl}
                      alt={proj.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#EAE6DD] to-[#DDD8CE] dark:from-[#161D2E] dark:to-[#0A0D14] text-[#4F6EF7]/60">
                      <Play className="w-7 h-7" />
                    </div>
                  )}
                </button>

                {/* Info & Actions */}
                <div className="p-3.5 space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                      {proj.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-tabular text-[#646973] dark:text-[#7E889F]">
                      <span>
                        {proj.sourceMeta.width}×{proj.sourceMeta.height}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(proj.sourceMeta.duration)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.zoomsCountLabel(proj.zoomCount)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(proj.updatedAt, lang)}</span>
                    </div>
                  </div>

                  {isConfirming ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteProject(proj.id);
                        }}
                        className="flex-1 py-1.5 px-2.5 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors cursor-pointer"
                      >
                        {t.confirmDeleteBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="py-1.5 px-3 text-xs font-medium text-[#333740] bg-[#EAE6DD] hover:bg-[#DFDAD0] dark:text-[#CBD5E1] dark:bg-[#1D263B] dark:hover:bg-[#26324E] rounded-lg transition-colors cursor-pointer"
                      >
                        {t.cancelDeleteBtn}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#F1F3F8] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:border-[#344263] rounded-lg transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3 text-[#4F6EF7]" />
                        <span>{t.openProjectBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(proj.id)}
                        title={t.deleteProjectBtn}
                        aria-label={t.deleteProjectBtn}
                        className="p-1.5 text-[#5F6570] hover:text-[#B91C1C] bg-[#EAE6DD] hover:bg-[#FEE2E2] border border-[#D3CDC1] dark:text-[#98A2B8] dark:hover:text-[#F87171] dark:bg-[#192032] dark:hover:bg-[#2A1B22] dark:border-[#2E3A56] rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
