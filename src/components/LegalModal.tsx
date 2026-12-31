import { X } from 'lucide-react';
import type { LegalDocs } from '../types';

export type LegalTab = 'terms' | 'privacy' | 'refund';

interface LegalModalProps {
  storeName: string;
  legal: LegalDocs;
  activeTab: LegalTab;
  onTabChange: (tab: LegalTab) => void;
  onClose: () => void;
}

const TABS: { id: LegalTab; label: string; title: string }[] = [
  { id: 'terms', label: 'Syarat & Ketentuan', title: 'Syarat & Ketentuan Layanan' },
  { id: 'privacy', label: 'Kebijakan Privasi', title: 'Kebijakan Privasi & Keamanan Data' },
  { id: 'refund', label: 'Revisi & Refund', title: 'Kebijakan Revisi & Pengembalian Dana' },
];

export function LegalModal({
  storeName,
  legal,
  activeTab,
  onTabChange,
  onClose,
}: LegalModalProps) {
  const currentMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0];
  const paragraphs = legal[activeTab]
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#051326]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <h2
            id="legal-modal-title"
            className="font-display text-lg font-bold text-[#0B1B33]"
          >
            Informasi Resmi {storeName}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup informasi resmi"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#52607A] hover:bg-[#F1F5F9] hover:text-[#0B1B33] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-[#E2E8F0] px-6 py-3">
          <div className="flex flex-wrap gap-1 rounded-lg bg-[#F1F5F9] p-1 w-fit">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-[#0B1B33] shadow-xs'
                    : 'text-[#52607A] hover:text-[#0B1B33]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4">
          <h3 className="font-display text-xl font-bold text-[#0B1B33]">
            {currentMeta.title}
          </h3>
          {paragraphs.map((text, index) => (
            <p
              key={`${activeTab}-${index}`}
              className="whitespace-pre-line text-sm leading-relaxed text-[#334155]"
            >
              {text}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
