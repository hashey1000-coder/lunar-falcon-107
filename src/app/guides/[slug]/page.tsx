import { pageAlternates } from "@/lib/site";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getGuideBySlug, GUIDES } from "@/lib/guides";
import type { Metadata } from "next";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) return { title: "Guide Not Found" };
  return {
    title: guide.title,
    description: guide.description,
    alternates: pageAlternates(`/guides/${slug}/`),
  };
}

export default async function GuidePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) notFound();

  const otherGuides = GUIDES.filter((g) => g.slug !== slug).slice(0, 3);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
      <nav className="text-sm text-ink/55 mb-6">
        <Link href="/" className="hover:text-brand">Home</Link>{" "}
        &rsaquo;{" "}
        <Link href="/guides/" className="hover:text-brand">Guides</Link>{" "}
        &rsaquo; {guide.title}
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <article className="lg:col-span-2">
          <div className="card p-6 md:p-8">
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-brand-soft text-brand">
                {guide.category}
              </span>
              <span className="text-xs text-ink/55">{guide.readTime}</span>
              <span className="flex items-center gap-1 text-xs text-brand bg-brand-soft px-2 py-0.5 rounded-full">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" />
                </svg>
                General information
              </span>
            </div>

            <h1 className="text-3xl md:text-4xl font-bold text-ink mb-2">
              {guide.title}
            </h1>
            <p className="text-ink/70 mb-6">{guide.description}</p>

            <div className="border-t border-line pt-6 guide-content">
              <div dangerouslySetInnerHTML={{ __html: markdownToHtml(guide.content) }} />
            </div>

            <div className="mt-8 pt-6 border-t border-line flex items-center gap-2 text-xs text-ink/55">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
              </svg>
              Last reviewed: {guide.lastReviewed}. This guide has not been reviewed by a clinician. It is general information only and is not a substitute for professional medical advice.
            </div>
          </div>
        </article>

        <aside className="space-y-6">
          <div className="bg-red-50 rounded-2xl border border-red-200 p-6">
            <h2 className="font-semibold text-red-900 mb-2">Emergency?</h2>
            <p className="text-sm text-red-800">
              If this is an emergency, call <strong>911</strong>. For poisoning, call Poison Help at <strong>1-800-222-1222</strong>.
            </p>
          </div>

          <div className="card p-6">
            <h2 className="font-semibold text-ink mb-4">Related guides</h2>
            <div className="space-y-3">
              {otherGuides.map((g) => (
                <Link
                  key={g.slug}
                  href={`/guides/${g.slug}/`}
                  className="block p-3 rounded-xl border border-line hover:border-brand hover:shadow-sm transition-all"
                >
                  <p className="text-sm font-medium text-ink">{g.title}</p>
                  <p className="text-xs text-ink/55 mt-1">{g.readTime}</p>
                </Link>
              ))}
            </div>
          </div>

          <div className="card p-6">
            <h2 className="font-semibold text-ink mb-3">Urgent care near you</h2>
            <p className="text-sm text-ink/70 mb-4">
              See the closest clinics that publish live waits, and their latest estimates.
            </p>
            <Link
              href="/near-me/"
              className="block text-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark transition-colors"
            >
              Search by location
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

function inlineFormat(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(
      /\[([^\]]+)\]\(([^)]+)\)/g,
      '<a href="$2">$1</a>'
    );
}

function markdownToHtml(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    if (line.startsWith("### ")) {
      out.push(`<h3>${inlineFormat(line.slice(4))}</h3>`);
      i++;
      continue;
    }

    if (line.startsWith("## ")) {
      out.push(`<h2>${inlineFormat(line.slice(3))}</h2>`);
      i++;
      continue;
    }

    if (line.startsWith("- ")) {
      out.push("<ul>");
      while (i < lines.length && lines[i].startsWith("- ")) {
        out.push(`<li>${inlineFormat(lines[i].slice(2))}</li>`);
        i++;
      }
      out.push("</ul>");
      continue;
    }

    const olMatch = line.match(/^(\d+)\. (.+)/);
    if (olMatch) {
      out.push("<ol>");
      while (i < lines.length) {
        const m = lines[i].match(/^(\d+)\. (.+)/);
        if (!m) break;
        out.push(`<li>${inlineFormat(m[2])}</li>`);
        i++;
      }
      out.push("</ol>");
      continue;
    }

    out.push(`<p>${inlineFormat(line)}</p>`);
    i++;
  }

  return out.join("\n");
}
