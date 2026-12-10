export default function DashboardLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="h-24 rounded-2xl border border-white/10 bg-white/[0.03]" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
      </div>
      <div className="h-64 rounded-2xl border border-white/10 bg-white/[0.03]" />
    </div>
  );
}
