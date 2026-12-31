import { Package, X } from 'lucide-react';
import type { StoreSettings } from '../types';
import { MyOrdersView } from './MyOrdersView';

interface MyOrdersDrawerProps {
  isOpen: boolean;
  settings: StoreSettings;
  currentUser: { uid: string; email: string | null; displayName: string | null } | null;
  onSignInCustomer: () => Promise<unknown>;
  onSignOutCustomer: () => Promise<unknown>;
  onClose: () => void;
  onTrackOrder: (orderCode: string) => void;
  onOrdersCountChange?: (count: number) => void;
}

export function MyOrdersDrawer({
  isOpen,
  settings,
  currentUser,
  onSignInCustomer,
  onSignOutCustomer,
  onClose,
  onTrackOrder,
  onOrdersCountChange,
}: MyOrdersDrawerProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#051326]/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-orders-drawer-title"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Package className="h-5 w-5 text-[#0B1B33]" aria-hidden="true" />
            <div>
              <h2
                id="my-orders-drawer-title"
                className="font-display text-lg font-bold leading-tight text-[#0B1B33]"
              >
                Pesanan Saya
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Status antrian & ACC admin terupdate otomatis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pesanan Saya"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#52607A] hover:bg-[#F1F5F9] hover:text-[#0B1B33] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <MyOrdersView
            settings={settings}
            currentUser={currentUser}
            onSignInCustomer={onSignInCustomer}
            onSignOutCustomer={onSignOutCustomer}
            onTrackOrder={(orderCode) => {
              onClose();
              onTrackOrder(orderCode);
            }}
            onBrowseCatalog={() => {
              onClose();
              const el = document.getElementById('katalog');
              if (el) el.scrollIntoView({ behavior: 'smooth' });
            }}
            onOrdersCountChange={onOrdersCountChange}
          />
        </div>
      </aside>
    </div>
  );
}
