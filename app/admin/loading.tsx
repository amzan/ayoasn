// Kerangka saat halaman admin memuat data (juga batas Suspense untuk navigasi antarhalaman admin).
export default function AdminLoading() {
  return (
    <div role="status" aria-label="Memuat" className="space-y-4">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-48 animate-pulse rounded-2xl bg-white" />
    </div>
  );
}
