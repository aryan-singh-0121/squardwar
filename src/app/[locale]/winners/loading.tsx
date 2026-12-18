export default function WinnersLoading() {
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-[#0B101C]" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-28 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-28 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
    </div>
  );
}
