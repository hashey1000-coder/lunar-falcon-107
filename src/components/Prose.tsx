import type { ReactNode } from "react";

export function Prose({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold">{title}</h1>
      {intro && <p className="mt-3 text-lg text-ink/70">{intro}</p>}
      <div className="mt-8 space-y-4 text-ink/80 leading-relaxed [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-ink [&_h2]:mt-10 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1 [&_a]:text-brand [&_a]:underline">
        {children}
      </div>
    </div>
  );
}
