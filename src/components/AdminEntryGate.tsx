import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';

interface AdminEntryGateProps {
  onUnlock: () => void;
}

const ENTRY_IMAGE_URL = '/assets/aistudio/file_0000000071989211a6830230216c7779_24111b6a.png';
const ENTRY_PASSKEY = 'admin123@#';

export const AdminEntryGate: React.FC<AdminEntryGateProps> = ({ onUnlock }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [passInput, setPassInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleOpenModal = () => {
    setErrorMsg('');
    setPassInput('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (passInput === ENTRY_PASSKEY) {
      setErrorMsg('');
      setModalOpen(false);
      onUnlock();
      return;
    }
    setErrorMsg('ভুল পাস কী! সঠিক অ্যাডমিন পাস কী দিন।');
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden bg-black select-none">
      {/* Aspect-locked image frame so the top-right emoji hotspot stays pixel-aligned on every screen */}
      <div className="relative aspect-[1672/941] w-full max-w-[min(100vw,calc(100dvh*1672/941))]">
        <img
          src={ENTRY_IMAGE_URL}
          alt=""
          draggable={false}
          className="block h-full w-full object-fill pointer-events-none"
        />

        {/* Invisible clickable hotspot aligned directly over the top-right angry emoji */}
        <button
          type="button"
          onClick={handleOpenModal}
          aria-label="Open Admin Passkey"
          className="absolute right-[1.2%] top-[2%] h-[15%] w-[8.8%] cursor-pointer rounded-full bg-transparent focus:outline-none"
        />
      </div>

      {/* Admin Panel Passkey Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-sm rounded-2xl border border-red-500/40 bg-[#0c111d] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setErrorMsg('');
              }}
              aria-label="Close"
              className="absolute right-3.5 top-3.5 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-500/40 bg-red-500/15 text-red-400">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">অ্যাডমিন প্যানেল পাস কী</h2>
                <p className="text-xs text-slate-400">ড্যাশবোর্ড ওপেন করতে পাস কী দিন</p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
              <input
                type="password"
                autoFocus
                value={passInput}
                onChange={(e) => {
                  setPassInput(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="পাস কী লিখুন..."
                className="w-full rounded-xl border border-white/15 bg-[#060a14] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-red-400 focus:outline-none"
              />

              {errorMsg && (
                <p className="text-xs font-medium text-red-400">{errorMsg}</p>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-500"
              >
                ওপেন করুন
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
