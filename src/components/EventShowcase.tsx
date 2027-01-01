import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Maximize2, X } from 'lucide-react';
import type { EventItem } from '../types';
import { resolveImageUrl } from '../utils/imageUrl';

interface EventShowcaseProps {
  events: EventItem[];
}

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

export function EventShowcase({ events }: EventShowcaseProps) {
  const activeEvents = useMemo(
    () => (events ?? []).filter((e) => e.active !== false && Boolean(e.mediaUrl)),
    [events]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; alt: string } | null>(null);

  useEffect(() => {
    if (currentIndex >= activeEvents.length) {
      setCurrentIndex(0);
    }
  }, [activeEvents.length, currentIndex]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxUrl]);

  if (activeEvents.length === 0) return null;

  const safeIndex = currentIndex < activeEvents.length ? currentIndex : 0;
  const current = activeEvents[safeIndex];
  const resolvedMedia = resolveImageUrl(current.mediaUrl);
  const safeCtaHref = getSafeCtaHref(current.ctaUrl);
  const isExternalCta = Boolean(safeCtaHref && /^https?:\/\//i.test(safeCtaHref));
  const hasMeta = Boolean(current.title || current.caption || safeCtaHref);
  const hasMultiple = activeEvents.length > 1;

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + activeEvents.length) % activeEvents.length);
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % activeEvents.length);
  };

  return (
    <section
      aria-label="Event & Pengumuman Terbaru"
      className="bg-[#061830] text-white border-b border-[#EAB949]/20"
    >
      <div className="mx-auto max-w-6xl px-4 pt-5 pb-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-xl border border-[#EAB949]/35 bg-[#051428] shadow-xl">
          {/* Header strip */}
          <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#071A36] px-4 py-2.5 sm:px-5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-[#F2C450]"
              />
              <span className="font-display text-xs font-bold uppercase tracking-wider text-[#F2C450] truncate">
                Event Terbaru
              </span>
              {current.createdAt && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline text-white/25">
                    ·
                  </span>
                  <span className="hidden sm:inline text-xs text-[#B8C6DA] truncate">
                    {current.createdAt}
                  </span>
                </>
              )}
            </div>

            {hasMultiple && (
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-medium text-[#CBD6E6] tabular-nums">
                  {safeIndex + 1} / {activeEvents.length}
                </span>
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Event sebelumnya"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/20 text-white hover:border-[#F2C450] hover:text-[#F2C450] cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Event berikutnya"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/20 text-white hover:border-[#F2C450] hover:text-[#F2C450] cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Media Area */}
          <div className="relative bg-[#040E1D]">
            {current.mediaType === 'video' ? (
              <video
                key={current.id}
                src={resolvedMedia}
                controls
                playsInline
                preload="metadata"
                className="block max-h-[460px] w-full bg-black object-contain"
              />
            ) : (
              <div className="group relative flex items-center justify-center">
                <img
                  key={current.id}
                  src={resolvedMedia}
                  alt={current.title || 'Event AKSARA.ID'}
                  referrerPolicy="no-referrer"
                  onClick={() =>
                    setLightboxUrl({
                      url: resolvedMedia,
                      alt: current.title || 'Event AKSARA.ID',
                    })
                  }
                  className="block max-h-[440px] w-full object-contain bg-[#040E1D] cursor-zoom-in"
                />
                <button
                  type="button"
                  onClick={() =>
                    setLightboxUrl({
                      url: resolvedMedia,
                      alt: current.title || 'Event AKSARA.ID',
                    })
                  }
                  aria-label="Perbesar gambar event"
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-[#051326]/80 px-2.5 py-1.5 text-xs font-medium text-white opacity-90 hover:border-[#F2C450] hover:text-[#F2C450] cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Perbesar</span>
                </button>
              </div>
            )}
          </div>

          {/* Editorial caption & CTA bar */}
          {hasMeta && (
            <div className="flex flex-col gap-3 border-t border-white/10 bg-[#071A36] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="min-w-0">
                {current.title && (
                  <h2 className="font-display text-base font-bold text-white sm:text-lg">
                    {current.title}
                  </h2>
                )}
                {current.caption && (
                  <p className="mt-1 text-sm leading-relaxed text-[#CBD6E6] whitespace-pre-line">
                    {current.caption}
                  </p>
                )}
              </div>

              {safeCtaHref && (
                <a
                  href={safeCtaHref}
                  target={isExternalCta ? '_blank' : undefined}
                  rel={isExternalCta ? 'noopener noreferrer' : undefined}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#F2C450] px-4 py-2 text-sm font-bold text-[#061830] transition-colors hover:bg-[#EAB949] whitespace-nowrap"
                >
                  <span>{current.ctaLabel || 'Lihat Selengkapnya'}</span>
                  {isExternalCta && (
                    <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                </a>
              )}
            </div>
          )}

          {/* Minimal indicator strip for multiple events */}
          {hasMultiple && (
            <div
              role="tablist"
              aria-label="Pilih slide event"
              className="flex items-center justify-center gap-2 border-t border-white/5 bg-[#051428] py-2.5"
            >
              {activeEvents.map((ev, idx) => {
                const isSelected = idx === safeIndex;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-label={`Tampilkan event ${idx + 1}${ev.title ? `: ${ev.title}` : ''}`}
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      isSelected ? 'w-7 bg-[#F2C450]' : 'w-2.5 bg-white/25 hover:bg-white/50'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau gambar event"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#030B17]/92 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Tutup pratinjau"
            className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 bg-[#061830] text-white hover:border-[#F2C450] hover:text-[#F2C450] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={lightboxUrl.url}
            alt={lightboxUrl.alt}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[94vw] rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </section>
  );
}
