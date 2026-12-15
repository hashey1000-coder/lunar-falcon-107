"use client";

import { useState } from "react";
import { FAQ_ITEMS, type FAQItem } from "@/lib/faq-data";

export function FAQ({ items = FAQ_ITEMS }: { items?: FAQItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div
          key={i}
          className="border border-line rounded-2xl bg-white overflow-hidden"
        >
          <h3 className="text-sm font-semibold text-ink">
            <button
              onClick={() => setOpenIndex(openIndex === i ? null : i)}
              className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-brand-soft/40 transition-colors font-semibold"
              aria-expanded={openIndex === i}
              aria-controls={`faq-panel-${i}`}
            >
              <span>{item.question}</span>
              <svg
                className={`w-5 h-5 text-brand flex-shrink-0 transition-transform duration-200 ${
                  openIndex === i ? "rotate-180" : ""
                }`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </h3>
          {/* Answers stay in the DOM for crawlers; aria-hidden keeps collapsed
              panels out of the screen-reader flow so aria-expanded is truthful */}
          <div
            id={`faq-panel-${i}`}
            aria-hidden={openIndex !== i}
            className={`overflow-hidden transition-[max-height] duration-200 ${
              openIndex === i ? "max-h-96" : "max-h-0"
            }`}
          >
            <div className="px-5 pb-4">
              <p className="text-sm text-ink/70 leading-relaxed">{item.answer}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
