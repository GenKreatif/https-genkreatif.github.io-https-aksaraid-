import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FaqItem } from '../types';

interface OfficialSectionsProps {
  faqs: FaqItem[];
}

export function OfficialSections({ faqs }: OfficialSectionsProps) {
  const [openFaqId, setOpenFaqId] = useState<string | null>(faqs[0]?.id ?? null);

  if (faqs.length === 0) return null;

  return (
    <section
      id="faq"
      className="border-t border-[#E2E8F0] bg-white py-14 lg:py-16"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B1B33] sm:text-3xl">
            Pertanyaan Umum (FAQ)
          </h2>
          <p className="mt-2 text-sm text-[#4E5E77]">
            Jawaban singkat mengenai alur pemesanan, revisi, keamanan berkas, dan pelacakan
            pesanan.
          </p>
        </div>

        <div className="mt-8 divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-white">
          {faqs.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-display text-sm font-semibold text-[#0B1B33] transition-colors hover:bg-[#F8FAFC] cursor-pointer sm:text-base"
                >
                  <span>{faq.question}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#52607A] transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm leading-relaxed text-[#4E5E77]">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
