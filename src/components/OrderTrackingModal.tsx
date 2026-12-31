import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  MessageCircle,
  Search,
  X,
} from 'lucide-react';
import type {
  OrderStatus,
  PublicOrderLookup,
  StoreSettings,
} from '../types';
import { extractFriendlyError } from '../firebase';
import { lookupOrderStatus } from '../utils/api';
import { buildWhatsAppUrl, formatRupiah } from '../utils/whatsapp';
import { MyOrdersView } from './MyOrdersView';

interface OrderTrackingModalProps {
  settings: StoreSettings;
  initialCode?: string;
  initialTab?: 'code' | 'mine';
  currentUser: { uid: string; email: string | null; displayName: string | null } | null;
  onSignInCustomer: () => Promise<unknown>;
  onSignOutCustomer?: () => Promise<unknown>;
  onClose: () => void;
}

const PROGRESS_STEPS: { key: OrderStatus; label: string; desc: string }[] = [
  { key: 'Dalam Antrian', label: 'Dalam Antrian', desc: 'Menunggu ACC' },
  { key: 'Di-ACC', label: 'Di-ACC Admin', desc: 'Dikonfirmasi' },
  { key: 'Diproses', label: 'Diproses', desc: 'Dikerjakan' },
  { key: 'Selesai', label: 'Selesai', desc: 'Siap dikirim' },
];

function getStepIndex(status: OrderStatus): number {
  if (status === 'Baru' || status === 'Dalam Antrian') return 0;
  if (status === 'Di-ACC') return 1;
  if (status === 'Diproses') return 2;
  if (status === 'Selesai') return 3;
  return -1;
}

function getStatusLabel(status: OrderStatus): string {
  if (status === 'Baru') return 'Dalam Antrian';
  return status;
}

function getStatusColorClass(status: OrderStatus): string {
  if (status === 'Selesai') return 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]';
  if (status === 'Dibatalkan') return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
  if (status === 'Di-ACC' || status === 'Diproses') {
    return 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]';
  }
  return 'text-[#92400E] bg-[#FFFBEB] border-[#FDE68A]';
}

export function OrderTrackingModal({
  settings,
  initialCode = '',
  initialTab,
  currentUser,
  onSignInCustomer,
  onSignOutCustomer,
  onClose,
}: OrderTrackingModalProps) {
  const [activeTab, setActiveTab] = useState<'code' | 'mine'>(
    initialTab ?? (initialCode ? 'code' : currentUser ? 'mine' : 'code')
  );
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicOrderLookup | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const runLookup = async (rawCode: string) => {
    const cleaned = rawCode.trim().toUpperCase();
    if (!cleaned) {
      setError('Masukkan kode pesanan Anda (contoh: AKS-261230-1234).');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const data = await lookupOrderStatus(cleaned);
      setResult(data);
    } catch (err: unknown) {
      setResult(null);
      setError(
        extractFriendlyError(
          err,
          'Gagal melacak pesanan. Silakan periksa kembali kode Anda.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode) {
      setCode(initialCode);
      if (initialTab !== 'mine') setActiveTab('code');
      void runLookup(initialCode);
    }
  }, [initialCode, initialTab]);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLookup(code);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(text);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      setCopiedCode(null);
    }
  };

  const activeStepIndex = result ? getStepIndex(result.status) : -1;

  const followUpUrl = result
    ? buildWhatsAppUrl(
        settings.whatsappNumber,
        `Halo ${settings.storeName}, saya ingin menanyakan perkembangan pesanan *${result.code}* (Status saat ini: ${getStatusLabel(result.status)}). Terima kasih.`
      )
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#051326]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-track-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <h2
            id="order-track-title"
            className="font-display text-lg font-bold text-[#0B1B33]"
          >
            Lacak Status Pesanan
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pelacakan pesanan"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#52607A] hover:bg-[#F1F5F9] hover:text-[#0B1B33] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="border-b border-[#E2E8F0] px-6 py-3">
          <div className="inline-flex rounded-lg bg-[#F1F5F9] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('code')}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'code'
                  ? 'bg-white text-[#0B1B33] shadow-xs'
                  : 'text-[#52607A] hover:text-[#0B1B33]'
              }`}
            >
              Cek Kode Rahasia
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mine')}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'mine'
                  ? 'bg-white text-[#0B1B33] shadow-xs'
                  : 'text-[#52607A] hover:text-[#0B1B33]'
              }`}
            >
              Pesanan Saya
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeTab === 'code' ? (
            <>
              <p className="text-sm text-[#4E5E77]">
                Masukkan kode rahasia pesanan (format <strong>AKS-XXXXXX-XXXX</strong>) untuk
                memantau antrian, status ACC admin, dan progres pengerjaan.
              </p>

              <form onSubmit={handleTrack} className="flex gap-2">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="AKS-261230-1234"
                    autoFocus
                    className="min-h-10 w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 text-sm font-medium uppercase tracking-wide tabular-nums text-[#0B1B33] placeholder:font-normal placeholder:normal-case placeholder:tracking-normal focus:border-[#0B1B33] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-10 rounded-lg bg-[#071A36] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0C2850] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {loading ? 'Mencari...' : 'Cek Status'}
                </button>
              </form>

              {error && (
                <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B]">
                  {error}
                </p>
              )}

              {result && (
                <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-display text-base font-bold tabular-nums text-[#0B1B33]">
                          {result.code}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCopy(result.code)}
                          aria-label="Salin kode pesanan"
                          className="inline-flex h-7 items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                        >
                          {copiedCode === result.code ? (
                            <>
                              <Check className="h-3 w-3 text-[#16A34A]" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Salin</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-[#52607A]">
                        Pemesan: {result.customerDisplay} · {result.createdAt}
                      </p>
                    </div>
                    <span
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${getStatusColorClass(result.status)}`}
                    >
                      {getStatusLabel(result.status)}
                    </span>
                  </div>

                  {result.status !== 'Dibatalkan' && (
                    <div className="grid grid-cols-4 gap-2">
                      {PROGRESS_STEPS.map((step, idx) => {
                        const done = idx <= activeStepIndex;
                        const current = idx === activeStepIndex;
                        return (
                          <div key={step.key} className="space-y-1.5">
                            <div
                              className={`h-1.5 rounded-full transition-colors ${
                                done ? 'bg-[#16A34A]' : 'bg-[#CBD5E1]'
                              }`}
                            />
                            <p
                              className={`text-[11px] leading-tight font-semibold ${
                                current
                                  ? 'text-[#15803D]'
                                  : done
                                    ? 'text-[#0B1B33]'
                                    : 'text-[#64748B]'
                              }`}
                            >
                              {step.label}
                            </p>
                            <p className="text-[10px] text-[#64748B]">{step.desc}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <ul className="space-y-1.5 border-t border-[#E2E8F0] pt-3 text-sm text-[#334155]">
                    {result.items.map((item, idx) => (
                      <li key={`${result.code}-${idx}`} className="flex justify-between gap-4">
                        <span>
                          {item.quantity}x {item.name}
                        </span>
                        <span className="tabular-nums font-medium">
                          {formatRupiah(item.subtotal)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-sm font-bold text-[#0B1B33]">
                    <span>Total ({result.paymentMethod})</span>
                    <span className="tabular-nums">{formatRupiah(result.total)}</span>
                  </div>

                  <a
                    href={followUpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#15803D]"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Tanyakan Progres via WhatsApp</span>
                  </a>
                </div>
              )}
            </>
          ) : (
            <MyOrdersView
              settings={settings}
              currentUser={currentUser}
              onSignInCustomer={onSignInCustomer}
              onSignOutCustomer={onSignOutCustomer}
              onTrackOrder={(orderCode) => {
                setCode(orderCode);
                setActiveTab('code');
                void runLookup(orderCode);
              }}
              onBrowseCatalog={() => {
                onClose();
                const el = document.getElementById('katalog');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
