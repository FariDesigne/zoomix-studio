import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Crown, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Language } from '../types/studio';

interface LicenseModalProps {
  t: Translations;
  lang: Language;
  isPro: boolean;
  activeKey: string | null;
  lockedFeatureName: string | null;
  onActivate: (key: string) => Promise<boolean>;
  onClose: () => void;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({
  t,
  isPro,
  activeKey,
  lockedFeatureName,
  onActivate,
  onClose,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setErrorMsg(null);
  }, [keyInput, lockedFeatureName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim() || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const ok = await onActivate(keyInput);
      if (!ok) {
        setErrorMsg(t.licenseInvalidError);
      } else {
        setKeyInput('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-[#12151E] border border-[#252B3B] rounded-xl p-6 space-y-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#161D2E] border border-[#2B3650] flex items-center justify-center p-1 relative">
              <img
                src="/zoomix-emblem.png"
                alt={t.brandName}
                className="w-full h-full object-contain select-none"
              />
              {isPro ? (
                <Crown className="w-3 h-3 text-[#FBBF24] absolute -top-1 -end-1 drop-shadow" />
              ) : (
                <KeyRound className="w-3 h-3 text-[#6C88FF] absolute -top-1 -end-1 drop-shadow" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-[#F1F3F8]">{t.licenseModalTitle}</h2>
              <p className="text-[11px] text-[#7E889F]">{t.brandName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-[#98A2B8] hover:text-[#F1F3F8] rounded-lg hover:bg-[#1B202C] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Locked feature explanation banner */}
        {!isPro && lockedFeatureName && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#FDE68A] leading-relaxed">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#FBBF24]" />
            <span>{t.licenseFeatureNotice(lockedFeatureName)}</span>
          </div>
        )}

        {isPro ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-lg bg-[#16A34A]/10 border border-[#16A34A]/30">
              <CheckCircle2 className="w-5 h-5 text-[#4ADE80] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#F1F3F8]">{t.licenseSuccessTitle}</p>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">{t.licenseSuccessBody}</p>
              </div>
            </div>

            {activeKey && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#0B0D12] border border-[#222733]">
                <span className="text-xs text-[#98A2B8]">{t.licenseActiveKeyLabel}</span>
                <span
                  dir="ltr"
                  className="text-xs font-mono-tabular font-semibold text-[#F1F3F8] tracking-wider"
                >
                  {activeKey}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 text-[11px] text-[#7E889F]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
              <span>{t.licenseOfflineNote}</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-lg transition-colors cursor-pointer"
            >
              {t.closeBtn}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Pro perks summary */}
            <div className="bg-[#0B0D12] border border-[#222733] rounded-lg p-3.5 space-y-2">
              {t.proBenefits.map((benefit, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs text-[#CBD5E1]">
                  <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                  <span>{benefit}</span>
                </div>
              ))}
            </div>

            {/* Key input */}
            <div className="space-y-1.5">
              <label
                htmlFor="zoomix-license-key-input"
                className="block text-xs font-medium text-[#CBD5E1]"
              >
                {t.licenseInputLabel}
              </label>
              <input
                id="zoomix-license-key-input"
                type="text"
                dir="ltr"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
                placeholder={t.licensePlaceholder}
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular tracking-widest uppercase bg-[#0B0D12] border border-[#2C3345] focus:border-[#4F6EF7] rounded-lg text-[#F1F3F8] placeholder:text-[#4B556B] focus:outline-none text-center"
              />
              {errorMsg && <p className="text-xs text-[#FCA5A5] mt-1">{errorMsg}</p>}
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[#7E889F]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#4F6EF7] shrink-0" />
              <span>{t.licenseOfflineNote}</span>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#1E2330]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#98A2B8] hover:text-[#F1F3F8] cursor-pointer"
              >
                {t.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={!keyInput.trim() || isSubmitting}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] disabled:bg-[#222733] disabled:text-[#6B748A] disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{t.licenseActivateBtn}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
