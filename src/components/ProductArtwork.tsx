import { useEffect, useId, useState } from 'react';
import type { ArtworkVariant } from '../types';
import { resolveImageUrl } from '../utils/imageUrl';

interface ProductArtworkProps {
  variant: ArtworkVariant;
  categoryLabel: string;
  highlight?: string;
  imageUrl?: string;
  altText?: string;
}

const PALETTES: Record<ArtworkVariant, { bg: string; plate: string; accent: string; ink: string }> = {
  editing: { bg: '#071B36', plate: '#F9FBFD', accent: '#E5B443', ink: '#0B2040' },
  layout: { bg: '#0C2447', plate: '#F7F9FC', accent: '#D9A52D', ink: '#0B2040' },
  journal: { bg: '#0A203E', plate: '#FBFBFD', accent: '#EAB949', ink: '#0B2040' },
  slides: { bg: '#081C38', plate: '#F5F8FC', accent: '#F0C454', ink: '#0B2040' },
  copywriting: { bg: '#0D2649', plate: '#F8FAFC', accent: '#E5B443', ink: '#0B2040' },
  infographic: { bg: '#092241', plate: '#F6F8FB', accent: '#E2B142', ink: '#0B2040' },
  cv: { bg: '#081A33', plate: '#FFFFFF', accent: '#D9A52D', ink: '#0B2040' },
  proposal: { bg: '#0A1E3A', plate: '#F8FAFC', accent: '#F0C454', ink: '#0B2040' },
  template: { bg: '#071830', plate: '#F5F8FC', accent: '#EAB949', ink: '#0B2040' },
};

export function ProductArtwork({
  variant,
  categoryLabel,
  highlight,
  imageUrl,
  altText,
}: ProductArtworkProps) {
  const palette = PALETTES[variant] ?? PALETTES.editing;
  const gradientId = useId();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const resolvedImageUrl = resolveImageUrl(imageUrl);
  const showCustomImage = Boolean(resolvedImageUrl && !imgFailed);

  return (
    <div
      className="relative aspect-[4/3] w-full overflow-hidden select-none"
      style={{ backgroundColor: palette.bg }}
    >
      {showCustomImage ? (
        <>
          <img
            src={resolvedImageUrl}
            alt={altText || categoryLabel}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#051326]/75 to-transparent"
            aria-hidden="true"
          />
        </>
      ) : (
      /* Subtle architectural curved motif echoing the AKSARA.ID banner */
      <svg
        viewBox="0 0 400 300"
        className="h-full w-full transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0E2E5C" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#040F1F" stopOpacity="0.95" />
          </linearGradient>
        </defs>
        <rect width="400" height="300" fill={`url(#${gradientId})`} />
        <path
          d="M-10,60 Q110,15 210,75 T420,40 L420,0 L-10,0 Z"
          fill="#12386B"
          opacity="0.35"
        />
        <path
          d="M-10,275 Q140,220 280,260 T420,235"
          fill="none"
          stroke={palette.accent}
          strokeWidth="1.5"
          opacity="0.45"
        />
        <path
          d="M-10,285 Q160,235 300,272 T420,248"
          fill="none"
          stroke={palette.accent}
          strokeWidth="0.75"
          opacity="0.25"
        />

        {variant === 'editing' && (
          <g transform="translate(115, 58)">
            <rect x="0" y="0" width="170" height="196" rx="6" fill={palette.plate} />
            <rect x="22" y="26" width="84" height="8" rx="2" fill={palette.ink} opacity="0.88" />
            <rect x="22" y="48" width="126" height="4" rx="2" fill={palette.ink} opacity="0.22" />
            <rect x="22" y="60" width="118" height="4" rx="2" fill={palette.ink} opacity="0.22" />
            <rect x="22" y="72" width="102" height="4" rx="2" fill={palette.accent} opacity="0.85" />
            <rect x="22" y="92" width="126" height="4" rx="2" fill={palette.ink} opacity="0.2" />
            <rect x="22" y="104" width="110" height="4" rx="2" fill={palette.ink} opacity="0.2" />
            <rect x="22" y="116" width="124" height="4" rx="2" fill={palette.ink} opacity="0.2" />
            <rect x="22" y="138" width="76" height="4" rx="2" fill={palette.accent} opacity="0.85" />
            <rect x="22" y="150" width="114" height="4" rx="2" fill={palette.ink} opacity="0.18" />
            {/* Fountain pen nib accent */}
            <g transform="translate(132, 118) rotate(32)">
              <path d="M0,0 L12,-34 L24,0 L12,42 Z" fill={palette.ink} />
              <path d="M12,-34 L12,18" stroke={palette.accent} strokeWidth="1.5" />
              <circle cx="12" cy="18" r="3" fill={palette.accent} />
            </g>
          </g>
        )}

        {variant === 'layout' && (
          <g transform="translate(92, 56)">
            <rect x="0" y="12" width="112" height="162" rx="4" fill="#DCE5F2" opacity="0.65" />
            <rect x="52" y="0" width="162" height="184" rx="6" fill={palette.plate} />
            <line x1="74" y1="28" x2="192" y2="28" stroke={palette.accent} strokeWidth="2.5" />
            <rect x="74" y="42" width="60" height="6" rx="2" fill={palette.ink} opacity="0.82" />
            <rect x="74" y="60" width="118" height="3" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="74" y="72" width="96" height="3" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="74" y="84" width="112" height="3" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="176" y="60" width="16" height="3" rx="1.5" fill={palette.accent} />
            <rect x="176" y="72" width="16" height="3" rx="1.5" fill={palette.accent} />
            <rect x="176" y="84" width="16" height="3" rx="1.5" fill={palette.accent} />
            <rect x="74" y="106" width="52" height="46" rx="3" fill={palette.ink} opacity="0.08" stroke={palette.ink} strokeOpacity="0.18" />
            <rect x="136" y="106" width="56" height="4" rx="2" fill={palette.ink} opacity="0.24" />
            <rect x="136" y="118" width="48" height="4" rx="2" fill={palette.ink} opacity="0.2" />
            <rect x="136" y="130" width="54" height="4" rx="2" fill={palette.ink} opacity="0.2" />
            <rect x="136" y="142" width="40" height="4" rx="2" fill={palette.ink} opacity="0.2" />
            <text x="192" y="170" textAnchor="end" fill={palette.ink} opacity="0.55" fontSize="10" fontWeight="600">
              iv
            </text>
          </g>
        )}

        {variant === 'journal' && (
          <g transform="translate(88, 66)">
            <path d="M12,18 Q62,0 112,22 L112,162 Q62,140 12,158 Z" fill={palette.plate} />
            <path d="M112,22 Q162,0 212,18 L212,158 Q162,140 112,162 Z" fill="#EBF0F7" />
            <rect x="28" y="42" width="68" height="5" rx="2" fill={palette.ink} opacity="0.82" />
            <rect x="28" y="58" width="68" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="28" y="69" width="60" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="28" y="80" width="66" height="3.5" rx="1.5" fill={palette.accent} />
            <rect x="28" y="96" width="64" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="28" y="107" width="54" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="128" y="42" width="64" height="5" rx="2" fill={palette.ink} opacity="0.7" />
            <rect x="128" y="58" width="66" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="128" y="69" width="58" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="128" y="88" width="66" height="44" rx="3" fill={palette.ink} opacity="0.08" />
            <path d="M138,120 L156,102 L170,112 L184,96" fill="none" stroke={palette.accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="112" y1="22" x2="112" y2="162" stroke={palette.ink} strokeOpacity="0.16" strokeWidth="1.5" />
          </g>
        )}

        {variant === 'slides' && (
          <g transform="translate(72, 62)">
            <rect x="28" y="18" width="228" height="148" rx="6" fill="#12325F" stroke={palette.accent} strokeOpacity="0.45" />
            <rect x="0" y="0" width="228" height="148" rx="6" fill={palette.plate} />
            <rect x="0" y="0" width="228" height="12" rx="6" fill={palette.ink} />
            <rect x="20" y="34" width="102" height="10" rx="2" fill={palette.ink} opacity="0.88" />
            <rect x="20" y="52" width="84" height="4" rx="2" fill={palette.ink} opacity="0.26" />
            <rect x="20" y="64" width="96" height="4" rx="2" fill={palette.ink} opacity="0.22" />
            <rect x="20" y="84" width="52" height="22" rx="4" fill={palette.accent} />
            <rect x="134" y="34" width="74" height="86" rx="4" fill={palette.ink} opacity="0.07" />
            <rect x="148" y="82" width="10" height="26" rx="1.5" fill={palette.ink} opacity="0.4" />
            <rect x="166" y="66" width="10" height="42" rx="1.5" fill={palette.ink} opacity="0.72" />
            <rect x="184" y="50" width="10" height="58" rx="1.5" fill={palette.accent} />
            <line x1="20" y1="128" x2="208" y2="128" stroke={palette.ink} strokeOpacity="0.1" />
          </g>
        )}

        {variant === 'copywriting' && (
          <g transform="translate(104, 56)">
            <rect x="0" y="0" width="192" height="184" rx="6" fill={palette.plate} />
            <circle cx="32" cy="34" r="10" fill={palette.accent} opacity="0.9" />
            <rect x="52" y="28" width="96" height="6" rx="2" fill={palette.ink} opacity="0.84" />
            <rect x="52" y="40" width="58" height="3.5" rx="1.5" fill={palette.ink} opacity="0.3" />
            <rect x="22" y="66" width="148" height="9" rx="2" fill={palette.ink} opacity="0.86" />
            <rect x="22" y="84" width="112" height="9" rx="2" fill={palette.ink} opacity="0.65" />
            <rect x="22" y="108" width="148" height="4" rx="2" fill={palette.ink} opacity="0.22" />
            <rect x="22" y="120" width="136" height="4" rx="2" fill={palette.ink} opacity="0.22" />
            <rect x="22" y="132" width="142" height="4" rx="2" fill={palette.ink} opacity="0.22" />
            <rect x="22" y="144" width="92" height="4" rx="2" fill={palette.accent} />
            <line x1="118" y1="142" x2="118" y2="152" stroke={palette.ink} strokeWidth="2" />
          </g>
        )}

        {variant === 'infographic' && (
          <g transform="translate(114, 48)">
            <rect x="0" y="0" width="172" height="204" rx="6" fill={palette.plate} />
            <rect x="0" y="0" width="172" height="44" rx="6" fill={palette.ink} />
            <rect x="20" y="16" width="92" height="7" rx="2" fill="#FFFFFF" opacity="0.92" />
            <rect x="20" y="29" width="56" height="3.5" rx="1.5" fill={palette.accent} />
            <circle cx="50" cy="86" r="24" fill="none" stroke={palette.ink} strokeOpacity="0.14" strokeWidth="8" />
            <path d="M50,62 A24,24 0 0,1 72,94" fill="none" stroke={palette.accent} strokeWidth="8" strokeLinecap="round" />
            <rect x="90" y="72" width="60" height="5" rx="2" fill={palette.ink} opacity="0.72" />
            <rect x="90" y="84" width="52" height="3.5" rx="1.5" fill={palette.ink} opacity="0.25" />
            <rect x="90" y="94" width="44" height="3.5" rx="1.5" fill={palette.ink} opacity="0.25" />
            <rect x="20" y="128" width="132" height="1" fill={palette.ink} opacity="0.12" />
            <rect x="20" y="144" width="38" height="42" rx="4" fill={palette.ink} opacity="0.07" />
            <rect x="67" y="144" width="38" height="42" rx="4" fill={palette.accent} opacity="0.25" />
            <rect x="114" y="144" width="38" height="42" rx="4" fill={palette.ink} opacity="0.07" />
            <rect x="28" y="156" width="22" height="5" rx="1.5" fill={palette.ink} opacity="0.75" />
            <rect x="75" y="156" width="22" height="5" rx="1.5" fill={palette.ink} opacity="0.82" />
            <rect x="122" y="156" width="22" height="5" rx="1.5" fill={palette.ink} opacity="0.75" />
          </g>
        )}

        {variant === 'cv' && (
          <g transform="translate(110, 50)">
            <rect x="0" y="0" width="180" height="200" rx="6" fill={palette.plate} />
            <rect x="20" y="20" width="64" height="8" rx="2" fill={palette.ink} opacity="0.9" />
            <rect x="20" y="34" width="96" height="4" rx="2" fill={palette.accent} />
            <line x1="20" y1="50" x2="160" y2="50" stroke={palette.ink} strokeOpacity="0.15" />
            <rect x="20" y="64" width="46" height="4" rx="2" fill={palette.ink} opacity="0.75" />
            <rect x="20" y="76" width="138" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="20" y="86" width="126" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="20" y="108" width="54" height="4" rx="2" fill={palette.ink} opacity="0.75" />
            <rect x="20" y="122" width="134" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="20" y="132" width="118" height="3.5" rx="1.5" fill={palette.ink} opacity="0.22" />
            <rect x="20" y="154" width="42" height="4" rx="2" fill={palette.ink} opacity="0.75" />
            <rect x="20" y="168" width="40" height="10" rx="2" fill={palette.ink} opacity="0.1" />
            <rect x="66" y="168" width="44" height="10" rx="2" fill={palette.ink} opacity="0.1" />
            <rect x="116" y="168" width="40" height="10" rx="2" fill={palette.accent} opacity="0.35" />
          </g>
        )}

        {variant === 'proposal' && (
          <g transform="translate(76, 62)">
            <rect x="0" y="8" width="120" height="164" rx="5" fill="#102C56" stroke={palette.accent} strokeOpacity="0.55" />
            <rect x="18" y="34" width="70" height="7" rx="2" fill="#FFFFFF" opacity="0.92" />
            <rect x="18" y="48" width="52" height="7" rx="2" fill={palette.accent} />
            <rect x="18" y="128" width="60" height="3.5" rx="1.5" fill="#FFFFFF" opacity="0.35" />
            <rect x="18" y="138" width="44" height="3.5" rx="1.5" fill="#FFFFFF" opacity="0.25" />
            <rect x="96" y="0" width="152" height="176" rx="6" fill={palette.plate} />
            <rect x="116" y="24" width="84" height="7" rx="2" fill={palette.ink} opacity="0.88" />
            <rect x="116" y="44" width="112" height="44" rx="4" fill={palette.ink} opacity="0.06" />
            <line x1="126" y1="60" x2="218" y2="60" stroke={palette.ink} strokeOpacity="0.12" />
            <line x1="126" y1="74" x2="218" y2="74" stroke={palette.ink} strokeOpacity="0.12" />
            <rect x="126" y="51" width="42" height="4" rx="1.5" fill={palette.ink} opacity="0.5" />
            <rect x="190" y="51" width="28" height="4" rx="1.5" fill={palette.accent} />
            <rect x="126" y="65" width="50" height="4" rx="1.5" fill={palette.ink} opacity="0.3" />
            <rect x="126" y="79" width="46" height="4" rx="1.5" fill={palette.ink} opacity="0.3" />
            <rect x="116" y="106" width="112" height="4" rx="2" fill={palette.ink} opacity="0.2" />
            <rect x="116" y="118" width="96" height="4" rx="2" fill={palette.ink} opacity="0.2" />
            <rect x="116" y="138" width="60" height="18" rx="3" fill={palette.ink} />
          </g>
        )}

        {variant === 'template' && (
          <g transform="translate(80, 58)">
            <rect x="44" y="0" width="166" height="122" rx="6" fill="#133463" stroke={palette.accent} strokeOpacity="0.45" />
            <rect x="18" y="22" width="176" height="128" rx="6" fill="#E6ECF5" />
            <rect x="0" y="42" width="192" height="132" rx="6" fill={palette.plate} />
            <rect x="18" y="62" width="84" height="8" rx="2" fill={palette.ink} opacity="0.88" />
            <rect x="18" y="78" width="116" height="4" rx="2" fill={palette.ink} opacity="0.22" />
            <rect x="18" y="96" width="48" height="58" rx="4" fill={palette.ink} opacity="0.08" />
            <rect x="74" y="96" width="48" height="58" rx="4" fill={palette.accent} opacity="0.24" />
            <rect x="130" y="96" width="44" height="58" rx="4" fill={palette.ink} opacity="0.08" />
          </g>
        )}
      </svg>
      )}

      {/* Quiet unboxed top label inside artwork frame */}
      <div className="pointer-events-none absolute top-3.5 left-4 right-4 flex items-center justify-between text-[11px] font-medium tracking-wide text-white/80">
        <span>{categoryLabel}</span>
        {highlight && <span className="text-[#F5CC65]">{highlight}</span>}
      </div>
    </div>
  );
}
