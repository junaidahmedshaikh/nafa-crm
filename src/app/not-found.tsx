import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="max-w-sm text-sm text-muted">The page or record you asked for does not exist, or you do not have access to it.</p>
      <Link href="/" className="text-sm font-medium text-accent hover:underline">Back to the dashboard</Link>
    </main>
  );
}
