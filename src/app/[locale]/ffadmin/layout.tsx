import type { ReactNode } from 'react';

export default function FfadminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-slate-900" style={{ colorScheme: 'light' }}>
      {children}
    </div>
  );
}
