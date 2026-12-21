/*
 * Purpose: Lightweight unauthenticated runtime health check endpoint for PaaS probes.
 * Features & Responsibilities:
 * - Responds immediately with HTTP 200 JSON status for Railway, Render, and Docker HEALTHCHECK probes.
 * - Avoids touching Supabase auth, databases, or external Free Fire APIs during container health polling.
 * - Supports both GET and HEAD probes with Cache-Control: no-store so readiness reflects live process state.
 * - Paired with proxy.ts stateless bypass so repeated orchestrator checks never consume rate-limit budget.
 */

import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const HEALTH_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
} as const;

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      status: 'healthy',
      service: 'squardwar',
    },
    { status: 200, headers: HEALTH_HEADERS },
  );
}

export async function HEAD() {
  return new NextResponse(null, { status: 200, headers: HEALTH_HEADERS });
}
