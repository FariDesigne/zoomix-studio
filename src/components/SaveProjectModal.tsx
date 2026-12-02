import React, { useState } from 'react';
import { Save, X } from 'lucide-react';
import { Translations } from '../i18n/translations';

interface SaveProjectModalProps {
  t: Translations;
  initialName: string;
  hasExistingId: boolean;
  isSaving: boolean;
  onSave: (name: string, asNewCopy: boolean) => void;
  onClose: () => void;
}

export const SaveProjectModal: React.FC<SaveProjectModalProps> = ({
  t,
  initialName,
  hasExistingId,
  isSaving,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(initialName);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(name, false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/75 backdrop-blur-xs p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-[#F7F5F0] dark:bg-[#12151E] border border-[#D3CDC1] dark:border-[#252B3B] rounded-xl p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-bold text-[#1A1C20] dark:text-[#F1F3F8]">{t.saveModalTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] rounded-lg hover:bg-[#EAE6DD] dark:hover:bg-[#1B202C] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block space-y-2">
          <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.projectNameLabel}</span>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-[#EAE6DD] dark:bg-[#0B0D12] border border-[#D3CDC1] dark:border-[#252B3B] rounded-lg text-[#1A1C20] dark:text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7]"
          />
        </label>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          {hasExistingId && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => onSave(name, true)}
              className="px-3.5 py-2 text-xs font-medium text-[#1A1C20] dark:text-[#CBD5E1] bg-[#EAE6DD] dark:bg-[#1B202C] hover:bg-[#DFDAD0] dark:hover:bg-[#252B3B] border border-[#D3CDC1] dark:border-[#2A3246] rounded-lg transition-colors cursor-pointer"
            >
              {t.saveAsNewBtn}
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{t.saveProjectBtn}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
