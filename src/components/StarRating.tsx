import { Star } from 'lucide-react';
import type { ProductReview } from '../types';

export function computeRatingStats(reviews: ProductReview[] = []): {
  average: number;
  count: number;
} {
  if (!reviews.length) {
    return { average: 0, count: 0 };
  }
  const sum = reviews.reduce((acc, r) => acc + Math.min(5, Math.max(1, r.rating)), 0);
  return {
    average: Number((sum / reviews.length).toFixed(1)),
    count: reviews.length,
  };
}

interface StarRatingProps {
  rating: number;
  size?: 'sm' | 'md';
}

export function StarRatingDisplay({ rating, size = 'sm' }: StarRatingProps) {
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Rating ${rating} dari 5`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= Math.round(rating);
        return (
          <Star
            key={star}
            className={`${iconClass} ${
              filled
                ? 'fill-[#E5B443] text-[#E5B443]'
                : 'fill-transparent text-[#CBD5E1]'
            }`}
            aria-hidden="true"
          />
        );
      })}
    </span>
  );
}

interface StarRatingInputProps {
  value: number;
  onChange: (next: number) => void;
}

export function StarRatingInput({ value, onChange }: StarRatingInputProps) {
  return (
    <div className="inline-flex items-center gap-1" role="radiogroup" aria-label="Pilih rating bintang">
      {[1, 2, 3, 4, 5].map((star) => {
        const active = star <= value;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} bintang`}
            onClick={() => onChange(star)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent transition-colors hover:bg-[#F1F5F9] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D9A52D]"
          >
            <Star
              className={`h-5 w-5 ${
                active
                  ? 'fill-[#E5B443] text-[#E5B443]'
                  : 'fill-transparent text-[#94A3B8]'
              }`}
              aria-hidden="true"
            />
          </button>
        );
      })}
      <span className="ml-1.5 text-sm font-semibold tabular-nums text-[#0B1B33]">
        {value}/5
      </span>
    </div>
  );
}
