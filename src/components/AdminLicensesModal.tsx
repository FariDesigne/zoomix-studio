import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  LICENSES_COLLECTION,
  OperationType,
} from '../config/firebaseConfig';
import { GENERATED_LICENSES_50 } from '../data/generatedLicenses50';

interface LicenseRecordRow {
  key: string;
  status: string;
  hardwareId: string | null;
  deviceLabel: string | null;
}

interface AdminLicensesModalProps {
  onClose: () => void;
}

export const AdminLicensesModal: React.FC<AdminLicensesModalProps> = ({ onClose }) => {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [rows, setRows] = useState<LicenseRecordRow[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return () => unsub();
  }, []);

  const loadLicenses = async () => {
    if (!auth.currentUser) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const snap = await getDocs(collection(db, LICENSES_COLLECTION));
      const list: LicenseRecordRow[] = snap.docs.map((d) => {
        const data = d.data() as Partial<LicenseRecordRow>;
        return {
          key: data.key || d.id,
          status: data.status || 'unused',
          hardwareId: data.hardwareId ?? null,
          deviceLabel: data.deviceLabel ?? null,
        };
      });
      list.sort((a, b) => a.key.localeCompare(b.key));
      setRows(list);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, LICENSES_COLLECTION);
      } catch {
        setErrorMsg('صلاحية الوصول محصورة بحساب المدير المسجّل فقط.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    if (user) {
      void loadLicenses();
    } else {
      setRows([]);
    }
  }, [user]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google.');
    }
  };

  const handleBatchUpload50 = async () => {
    if (!auth.currentUser || isBusy || GENERATED_LICENSES_50.length === 0) return;
    setIsBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const existingSnap = await getDocs(collection(db, LICENSES_COLLECTION));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));

      const batch = writeBatch(db);
      let toCreate = 0;

      for (const key of GENERATED_LICENSES_50) {
        if (existingIds.has(key)) continue;
        batch.set(doc(db, LICENSES_COLLECTION, key), {
          key,
          status: 'unused',
          hardwareId: null,
          deviceLabel: null,
          activatedAt: null,
          createdAt: serverTimestamp(),
        });
        toCreate += 1;
      }

      if (toCreate > 0) {
        await batch.commit();
      }

      setStatusMsg(
        toCreate > 0
          ? `تمت إضافة ${toCreate} مفتاح جديد إلى Firestore دفعة واحدة بنجاح.`
          : 'جميع المفاتيح موجودة مسبقاً في Firestore.'
      );
      await loadLicenses();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, LICENSES_COLLECTION);
      } catch {
        setErrorMsg('تعذر رفع المفاتيح. تأكد من تسجيل الدخول بحساب المدير المصرّح له.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyAll = async () => {
    const keysToCopy = rows.length > 0 ? rows.map((r) => r.key) : GENERATED_LICENSES_50;
    if (keysToCopy.length === 0) return;
    try {
      await navigator.clipboard.writeText(keysToCopy.join('\n'));
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/80 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl bg-[#F7F5F0] dark:bg-[#12151E] border border-[#D3CDC1] dark:border-[#252B3B] rounded-xl p-6 space-y-4 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#3B5BDB] dark:text-[#4F6EF7]" />
            <div>
              <h2 className="text-base font-bold text-[#1A1C20] dark:text-[#F1F3F8]">
                إدارة مفاتيح التفعيل — Firestore
              </h2>
              <p className="text-[11px] text-[#5F6570] dark:text-[#7E889F]">
                عرض وإدارة مفاتيح التفعيل عبر Firestore
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] rounded-lg hover:bg-[#EAE6DD] dark:hover:bg-[#1B202C] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!user ? (
          <div className="p-5 rounded-xl bg-[#EAE6DD] dark:bg-[#0B0D12] border border-[#D3CDC1] dark:border-[#222733] text-center space-y-3">
            <p className="text-xs text-[#333740] dark:text-[#CBD5E1]">
              سجّل الدخول بحساب Google المصرّح له لإدارة المفاتيح في Firestore
              ومتابعة حالة تفعيل كل جهاز.
            </p>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-lg cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>تسجيل الدخول عبر Google</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#EAE6DD] dark:bg-[#0B0D12] border border-[#D3CDC1] dark:border-[#222733]">
            <span className="text-xs text-[#333740] dark:text-[#CBD5E1]" dir="ltr">
              {user.email}
            </span>
            <div className="flex items-center gap-2">
              {GENERATED_LICENSES_50.length > 0 && (
                <button
                  type="button"
                  onClick={handleBatchUpload50}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>رفع {GENERATED_LICENSES_50.length} مفتاح دفعة واحدة</span>
                </button>
              )}
              {(rows.length > 0 || GENERATED_LICENSES_50.length > 0) && (
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A1C20] dark:text-[#CBD5E1] bg-[#F7F5F0] dark:bg-[#1B202C] hover:bg-[#DFDAD0] dark:hover:bg-[#252B3B] border border-[#D3CDC1] dark:border-transparent rounded-lg cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedAll ? 'تم النسخ!' : `نسخ المفاتيح (${rows.length || GENERATED_LICENSES_50.length})`}</span>
                </button>
              )}
              <button
                type="button"
                onClick={loadLicenses}
                disabled={isBusy}
                aria-label="Refresh"
                className="p-1.5 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] bg-[#F7F5F0] dark:bg-[#1B202C] border border-[#D3CDC1] dark:border-transparent rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => signOut(auth)}
                aria-label="Sign out"
                className="p-1.5 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#B91C1C] dark:hover:text-[#FCA5A5] bg-[#F7F5F0] dark:bg-[#1B202C] border border-[#D3CDC1] dark:border-transparent rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-[#D1FAE5] dark:bg-[#16A34A]/10 border border-[#6EE7B7] dark:border-[#16A34A]/30 text-xs text-[#047857] dark:text-[#4ADE80]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#DC2626]/10 border border-[#FCA5A5] dark:border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
            {errorMsg}
          </div>
        )}

        {rows.length > 0 && (
          <div className="flex-1 overflow-y-auto border border-[#D3CDC1] dark:border-[#222733] rounded-lg divide-y divide-[#DDD8CE] dark:divide-[#1E2330] bg-[#EAE6DD] dark:bg-[#0B0D12]">
            {rows.map((row) => (
              <div
                key={row.key}
                className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#6C88FF]" />
                  <span dir="ltr" className="font-mono-tabular font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                    {row.key}
                  </span>
                </div>
                <div className="flex items-center gap-2" dir="ltr">
                  {row.hardwareId && (
                    <span className="text-[10px] font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                      {row.deviceLabel ? `${row.deviceLabel} · ` : ''}
                      {row.hardwareId.slice(0, 14)}...
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      row.status === 'active'
                        ? 'bg-[#DBEAFE] dark:bg-[#4F6EF7]/20 text-[#1D4ED8] dark:text-[#93C5FD]'
                        : row.status === 'revoked'
                        ? 'bg-[#FEE2E2] dark:bg-[#DC2626]/20 text-[#B91C1C] dark:text-[#FCA5A5]'
                        : 'bg-[#D1FAE5] dark:bg-[#16A34A]/20 text-[#047857] dark:text-[#4ADE80]'
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
