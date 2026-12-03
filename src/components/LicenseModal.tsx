import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Crown,
  KeyRound,
  Lock,
  X,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Language } from '../types/studio';
import { LicenseActivationResult } from '../utils/license';

interface LicenseModalProps {
  t: Translations;
  lang: Language;
  isPro: boolean;
  activeKey: string | null;
  lockedFeatureName: string | null;
  onActivate: (key: string) => Promise<LicenseActivationResult>;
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
      const res = await onActivate(keyInput);
      if (!res.valid) {
        switch (res.status) {
          case 'not_found':
            setErrorMsg(t.licenseNotFoundError);
            break;
          case 'bound_other_device':
            setErrorMsg(t.licenseBoundOtherDeviceError);
            break;
          case 'revoked':
            setErrorMsg(t.licenseRevokedError);
            break;
          case 'network_error':
          case 'permission_error':
            setErrorMsg(t.licenseNetworkError);
            break;
          case 'invalid_format':
          default:
            setErrorMsg(t.licenseInvalidError);
            break;
        }
      } else {
        setKeyInput('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-[#F7F5F0] dark:bg-[#161D2E] border border-[#D3CDC1] dark:border-[#344263] rounded-xl p-6 space-y-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#EAE6DD] dark:bg-[#1D263B] border border-[#D3CDC1] dark:border-[#344263] flex items-center justify-center p-1 relative">
              <img
                src="/zoomix-emblem.png"
                alt={t.brandName}
                className="w-full h-full object-contain select-none"
              />
              {isPro ? (
                <Crown className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24] absolute -top-1 -end-1 drop-shadow" />
              ) : (
                <KeyRound className="w-3 h-3 text-[#3B5BDB] dark:text-[#6C88FF] absolute -top-1 -end-1 drop-shadow" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1A1C20] dark:text-[#F1F3F8]">{t.licenseModalTitle}</h2>
              <p className="text-[11px] text-[#5F6570] dark:text-[#7E889F]">{t.brandName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] rounded-lg hover:bg-[#EAE6DD] dark:hover:bg-[#222B42] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Locked feature explanation banner */}
        {!isPro && lockedFeatureName && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF3C7] dark:bg-[#F59E0B]/10 border border-[#FCD34D] dark:border-[#F59E0B]/30 text-xs text-[#92400E] dark:text-[#FDE68A] leading-relaxed">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309] dark:text-[#FBBF24]" />
            <span>{t.licenseFeatureNotice(lockedFeatureName)}</span>
          </div>
        )}

        {isPro ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-lg bg-[#D1FAE5] dark:bg-[#16A34A]/10 border border-[#6EE7B7] dark:border-[#16A34A]/30">
              <CheckCircle2 className="w-5 h-5 text-[#047857] dark:text-[#4ADE80] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">{t.licenseSuccessTitle}</p>
                <p className="text-xs text-[#333740] dark:text-[#CBD5E1] leading-relaxed">{t.licenseSuccessBody}</p>
              </div>
            </div>

            {activeKey && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#2B354E]">
                <span className="text-xs text-[#4A4F5A] dark:text-[#98A2B8]">{t.licenseActiveKeyLabel}</span>
                <span
                  dir="ltr"
                  className="text-xs font-mono-tabular font-semibold text-[#1A1C20] dark:text-[#F1F3F8] tracking-wider"
                >
                  {activeKey}
                </span>
              </div>
            )}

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
            <div className="bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#2B354E] rounded-lg p-3.5 space-y-2">
              {t.proBenefits.map((benefit, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs text-[#2A2E37] dark:text-[#CBD5E1]">
                  <Check className="w-3.5 h-3.5 text-[#047857] dark:text-[#4ADE80] shrink-0" />
                  <span>{benefit}</span>
                </div>
              ))}
            </div>

            {/* Key input */}
            <div className="space-y-1.5">
              <label
                htmlFor="zoomix-license-key-input"
                className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]"
              >
                {t.licenseInputLabel}
              </label>
              <input
                id="zoomix-license-key-input"
                type="text"
                dir={keyInput ? 'ltr' : 'auto'}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
                placeholder={t.licensePlaceholder}
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular tracking-widest uppercase bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#344263] focus:border-[#4F6EF7] rounded-lg text-[#1A1C20] dark:text-[#F1F3F8] placeholder:font-sans placeholder:tracking-normal placeholder:normal-case placeholder:text-[#7E838E] dark:placeholder:text-[#5B6885] focus:outline-none text-center"
              />
              {errorMsg && <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] mt-1">{errorMsg}</p>}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#DDD8CE] dark:border-[#2B3650]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] cursor-pointer"
              >
                {t.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={!keyInput.trim() || isSubmitting}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] disabled:bg-[#DDD8CE] dark:disabled:bg-[#222A3F] disabled:text-[#646973] dark:disabled:text-[#6B748A] disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{isSubmitting ? t.licenseActivatingBtn : t.licenseActivateBtn}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
