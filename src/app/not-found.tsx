import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-20 text-center">
      <h1 className="text-4xl font-bold">Page not found</h1>
      <p className="mt-3 text-ink/70">That page doesn&apos;t exist. Try browsing by state or finding a clinic near you.</p>
      <div className="mt-6 flex justify-center gap-6">
        <Link href="/urgent-care/" className="link">By state</Link>
        <Link href="/near-me/" className="link">Near me</Link>
      </div>
      <p className="mt-10 text-sm text-rose-800">If this is an emergency, call 911.</p>
    </div>
  );
}
