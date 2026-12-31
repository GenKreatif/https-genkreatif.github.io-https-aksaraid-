import { useState } from 'react';
import { ArrowDown, MessageCircle } from 'lucide-react';
import type { StoreSettings } from '../types';
import {
  BANNER_IMAGE_PATH,
  buildConsultationMessage,
  buildWhatsAppUrl,
} from '../utils/whatsapp';

interface HeroSectionProps {
  settings: StoreSettings;
  onOpenMyOrders: () => void;
  onOpenSettings: () => void;
}

export function HeroSection({ settings, onOpenMyOrders, onOpenSettings }: HeroSectionProps) {
  const [bannerError, setBannerError] = useState(false);
  const consultationUrl = buildWhatsAppUrl(
    settings.whatsappNumber,
    buildConsultationMessage(settings)
  );

  return (
    <section
      id="beranda"
      className="bg-[#061830] text-white border-b border-[#EAB949]/25"
    >
      {/* Full unobstructed banner display using the user's provided image */}
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-xl border border-[#EAB949]/30 bg-[#051428] shadow-2xl">
          {!bannerError ? (
            <img
              src={BANNER_IMAGE_PATH}
              alt="AKSARA.ID — Kreativitas dalam Karya, Kualitas dalam Setiap Kata"
              referrerPolicy="no-referrer"
              onError={() => setBannerError(true)}
              className="block w-full h-auto max-h-[380px] object-cover object-center"
            />
          ) : (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center bg-gradient-to-br from-[#0A254A] to-[#051326]">
              <h2 className="font-display text-4xl font-extrabold tracking-tight text-white">
                {settings.storeName}
              </h2>
              <p className="mt-2 text-base italic text-[#F2C450]">
                Kreativitas dalam Karya, Kualitas dalam Setiap Kata.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Balanced Editorial Hero Copy & Primary WhatsApp Action */}
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-12">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-display text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {settings.heroHeadline}
            </h1>
            <p className="mt-3 text-base leading-relaxed text-[#CBD6E6]">
              {settings.heroSubheadline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href={consultationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15803D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C450] whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Chat WhatsApp Sekarang</span>
            </a>
            <a
              href="#katalog"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/25 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:border-[#F2C450] hover:text-[#F2C450] whitespace-nowrap shrink-0"
            >
              <span>Lihat Katalog</span>
              <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Clean unboxed metadata strip — no pills */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5 text-sm text-[#B8C6DA]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{settings.operatingHours}</span>
            <span aria-hidden="true" className="text-[#F2C450]">·</span>
            <span>{settings.locationNote}</span>
            <span aria-hidden="true" className="text-[#F2C450]">·</span>
            <span>Revisi terjamin</span>
            <span aria-hidden="true" className="text-[#F2C450]">·</span>
            <span>Pesan otomatis</span>
          </div>
          <div className="md:hidden flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenMyOrders}
              className="text-xs font-medium text-white underline underline-offset-4 cursor-pointer"
            >
              Pesanan Saya
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-xs font-medium text-[#F2C450] underline underline-offset-4 cursor-pointer"
            >
              Kelola Toko
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
