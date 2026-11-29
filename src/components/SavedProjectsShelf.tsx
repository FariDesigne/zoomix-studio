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
    <section className="mt-8 pt-6 border-t border-[#1E2330]">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2 text-[#F1F3F8]">
          <FolderOpen className="w-4 h-4 text-[#4F6EF7]" />
          <h2 className="text-sm font-semibold">{t.savedProjectsTitle}</h2>
          <span className="text-xs text-[#7E889F]">·</span>
          <span className="text-xs font-mono-tabular text-[#7E889F]">{projects.length}</span>
        </div>
      </div>

      {projects.length === 0 ? (
        <p className="text-xs text-[#7E889F] leading-relaxed">{t.savedProjectsEmpty}</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((proj) => {
            const isConfirming = confirmDeleteId === proj.id;
            const isCurrent = proj.id === activeProjectId;

            return (
              <div
                key={proj.id}
                className={`bg-[#12151E] border rounded-xl overflow-hidden flex flex-col justify-between transition-colors ${
                  isCurrent ? 'border-[#4F6EF7]' : 'border-[#222733] hover:border-[#323A4E]'
                }`}
              >
                {/* Thumbnail Preview */}
                <button
                  type="button"
                  onClick={() => onOpenProject(proj.id)}
                  className="relative aspect-video w-full bg-[#090B10] overflow-hidden text-start group cursor-pointer"
                >
                  {proj.thumbnailDataUrl ? (
                    <img
                      src={proj.thumbnailDataUrl}
                      alt={proj.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#141824] to-[#0B0D12] text-[#4F6EF7]/60">
                      <Play className="w-7 h-7" />
                    </div>
                  )}
                </button>

                {/* Info & Actions */}
                <div className="p-3.5 space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[#F1F3F8] truncate">{proj.name}</h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-tabular text-[#7E889F]">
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
                        className="py-1.5 px-3 text-xs font-medium text-[#CBD5E1] bg-[#1B202C] hover:bg-[#252B3B] rounded-lg transition-colors cursor-pointer"
                      >
                        {t.cancelDeleteBtn}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-[#F1F3F8] bg-[#1B202C] hover:bg-[#252B3B] border border-[#2A3246] rounded-lg transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3 text-[#4F6EF7]" />
                        <span>{t.openProjectBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(proj.id)}
                        title={t.deleteProjectBtn}
                        aria-label={t.deleteProjectBtn}
                        className="p-1.5 text-[#98A2B8] hover:text-[#F87171] bg-[#141822] hover:bg-[#2A1B22] border border-[#222733] rounded-lg transition-colors cursor-pointer"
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
