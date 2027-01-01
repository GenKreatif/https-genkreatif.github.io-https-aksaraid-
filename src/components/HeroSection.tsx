import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  MessageCircle,
  X,
} from 'lucide-react';
import type { EventItem, StoreSettings } from '../types';
import { resolveImageUrl } from '../utils/imageUrl';
import {
  BANNER_IMAGE_PATH,
  buildConsultationMessage,
  buildWhatsAppUrl,
} from '../utils/whatsapp';

interface HeroSectionProps {
  settings: StoreSettings;
  events: EventItem[];
  onOpenMyOrders: () => void;
  onOpenSettings: () => void;
}

type HeroSlide =
  | {
      kind: 'brand';
      id: string;
      label: string;
    }
  | {
      kind: 'event';
      id: string;
      label: string;
      event: EventItem;
    };

const AUTO_SLIDE_INTERVAL_MS = 3000;

function getSafeCtaHref(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function HeroSection({
  settings,
  events,
  onOpenMyOrders,
  onOpenSettings,
}: HeroSectionProps) {
  const [bannerError, setBannerError] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const consultationUrl = buildWhatsAppUrl(
    settings.whatsappNumber,
    buildConsultationMessage(settings)
  );

  const activeEvents = useMemo(
    () => (events ?? []).filter((e) => e.active !== false && Boolean(e.mediaUrl)),
    [events]
  );

  const slides: HeroSlide[] = useMemo(
    () => [
      { kind: 'brand', id: 'slide-brand', label: settings.storeName || 'AKSARA.ID' },
      ...activeEvents.map((event) => ({
        kind: 'event' as const,
        id: event.id,
        label: event.title || 'Event & Promo Terbaru',
        event,
      })),
    ],
    [activeEvents, settings.storeName]
  );

  const hasMultiple = slides.length > 1;
  const safeIndex = currentIndex < slides.length ? currentIndex : 0;
  const currentSlide = slides[safeIndex];

  useEffect(() => {
    if (currentIndex >= slides.length) {
      setCurrentIndex(0);
    }
  }, [slides.length, currentIndex]);

  // Reset video-playing guard whenever user moves off a video slide
  useEffect(() => {
    if (currentSlide?.kind !== 'event' || currentSlide.event.mediaType !== 'video') {
      setIsVideoPlaying(false);
    }
  }, [currentSlide]);

  // Automatic horizontal sliding between AKSARA.ID and Event banners
  useEffect(() => {
    if (!hasMultiple || isHovered || isVideoPlaying || lightbox) return;
    const timer = window.setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % slides.length);
    }, AUTO_SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [hasMultiple, isHovered, isVideoPlaying, lightbox, slides.length]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % slides.length);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!hasMultiple || touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const deltaX = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(deltaX) > 45) {
      if (deltaX < 0) handleNext();
      else handlePrev();
    }
  };

  const activeEventCta =
    currentSlide.kind === 'event' ? getSafeCtaHref(currentSlide.event.ctaUrl) : null;
  const isExternalCta = Boolean(activeEventCta && /^https?:\/\//i.test(activeEventCta));

  return (
    <section
      id="beranda"
      className="bg-[#061830] text-white border-b border-[#EAB949]/25"
    >
      {/* Unified auto-sliding banner carousel: AKSARA.ID ↔ Event / Diskon */}
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:px-8">
        <div
          className="relative overflow-hidden rounded-xl border border-[#EAB949]/35 bg-[#051428] shadow-2xl"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          aria-roledescription="carousel"
          aria-label="Banner AKSARA.ID dan Event Promo Terbaru"
        >
          {/* Sliding Track */}
          <div
            className="flex transition-transform duration-700 ease-in-out will-change-transform"
            style={{ transform: `translateX(-${safeIndex * 100}%)` }}
          >
            {slides.map((slide) => {
              if (slide.kind === 'brand') {
                return (
                  <div
                    key={slide.id}
                    className="relative h-[200px] w-full shrink-0 sm:h-[300px] lg:h-[380px] bg-[#051428] flex items-center justify-center"
                  >
                    {!bannerError ? (
                      <img
                        src={BANNER_IMAGE_PATH}
                        alt="AKSARA.ID — Kreativitas dalam Karya, Kualitas dalam Setiap Kata"
                        referrerPolicy="no-referrer"
                        onError={() => setBannerError(true)}
                        className="block h-full w-full object-contain bg-[#051428]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center bg-gradient-to-br from-[#0A254A] to-[#051326]">
                        <h2 className="font-display text-4xl font-extrabold tracking-tight text-white">
                          {settings.storeName}
                        </h2>
                        <p className="mt-2 text-base italic text-[#F2C450]">
                          Kreativitas dalam Karya, Kualitas dalam Setiap Kata.
                        </p>
                      </div>
                    )}
                  </div>
                );
              }

              const ev = slide.event;
              const resolvedMedia = resolveImageUrl(ev.mediaUrl);
              return (
                <div
                  key={slide.id}
                  className="relative h-[200px] w-full shrink-0 sm:h-[300px] lg:h-[380px] bg-[#040E1D] flex items-center justify-center"
                >
                  {ev.mediaType === 'video' ? (
                    <video
                      src={resolvedMedia}
                      controls
                      playsInline
                      preload="metadata"
                      onPlay={() => setIsVideoPlaying(true)}
                      onPause={() => setIsVideoPlaying(false)}
                      onEnded={() => setIsVideoPlaying(false)}
                      className="block h-full w-full bg-black object-contain"
                    />
                  ) : (
                    <>
                      <img
                        src={resolvedMedia}
                        alt={ev.title || 'Event AKSARA.ID'}
                        referrerPolicy="no-referrer"
                        onClick={() =>
                          setLightbox({
                            url: resolvedMedia,
                            alt: ev.title || 'Event AKSARA.ID',
                          })
                        }
                        className="block h-full w-full object-contain bg-[#040E1D] cursor-zoom-in"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            url: resolvedMedia,
                            alt: ev.title || 'Event AKSARA.ID',
                          })
                        }
                        aria-label="Perbesar gambar event"
                        className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-[#051326]/85 px-2.5 py-1.5 text-xs font-medium text-white hover:border-[#F2C450] hover:text-[#F2C450] cursor-pointer"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Perbesar</span>
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Left / Right Manual Navigation Arrows */}
          {hasMultiple && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Geser ke slide sebelumnya"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-[#051326]/75 text-white backdrop-blur-xs transition-colors hover:border-[#F2C450] hover:text-[#F2C450] cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Geser ke slide berikutnya"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-[#051326]/75 text-white backdrop-blur-xs transition-colors hover:border-[#F2C450] hover:text-[#F2C450] cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}

          {/* Compact Slide Footer Bar: active label, optional Event CTA, and dot indicators */}
          {hasMultiple && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#071A36] px-4 py-2.5 sm:px-5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-[#F2C450]"
                />
                <span className="truncate text-xs font-semibold text-white sm:text-sm">
                  {currentSlide.label}
                </span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {currentSlide.kind === 'event' && activeEventCta && (
                  <a
                    href={activeEventCta}
                    target={isExternalCta ? '_blank' : undefined}
                    rel={isExternalCta ? 'noopener noreferrer' : undefined}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[#F2C450] px-3 py-1 text-xs font-bold text-[#061830] transition-colors hover:bg-[#EAB949] whitespace-nowrap"
                  >
                    <span>{currentSlide.event.ctaLabel || 'Pesan Sekarang'}</span>
                    {isExternalCta && (
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </a>
                )}

                <div
                  role="tablist"
                  aria-label="Pilih slide banner"
                  className="flex items-center gap-1.5"
                >
                  {slides.map((slide, idx) => {
                    const isSelected = idx === safeIndex;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-label={`Tampilkan slide ${slide.label}`}
                        onClick={() => setCurrentIndex(idx)}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          isSelected
                            ? 'w-7 bg-[#F2C450]'
                            : 'w-2 bg-white/30 hover:bg-white/60'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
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

      {/* Full-size lightbox for event banner images */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau gambar event"
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#030B17]/92 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Tutup pratinjau"
            className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 bg-[#061830] text-white hover:border-[#F2C450] hover:text-[#F2C450] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={lightbox.url}
            alt={lightbox.alt}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[94vw] rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </section>
  );
}
