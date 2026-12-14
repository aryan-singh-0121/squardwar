'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  ExternalLink,
  IndianRupee,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { buildUpiPaymentUri, isValidUpiId, SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function UpiPaymentQrCard({
  amountInr,
  upiId = SQUAD_WAR_UPI_ID,
  note = 'Squad War AR-Token',
}: {
  amountInr: number;
  upiId?: string;
  note?: string;
}) {
  const safeAmount = Math.max(10, Math.min(10000, Math.round(Number(amountInr) || 100)));
  const cleanUpi = isValidUpiId(upiId) ? upiId.trim() : SQUAD_WAR_UPI_ID;
  const upiUri = buildUpiPaymentUri({ amountInr: safeAmount, upiId: cleanUpi, note });
  const [qrResult, setQrResult] = useState<{ uri: string; dataUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const generating = !qrResult || qrResult.uri !== upiUri;
  const qrDataUrl = qrResult?.uri === upiUri ? qrResult.dataUrl : '';

  useEffect(() => {
    let active = true;

    const generateQr = async () => {
      try {
        const [url] = await Promise.all([
          QRCode.toDataURL(upiUri, {
            width: 340,
            margin: 2,
            errorCorrectionLevel: 'H',
            color: {
              dark: '#0B1120',
              light: '#FFFFFF',
            },
          }),
          new Promise((resolve) => setTimeout(resolve, 260)),
        ]);
        if (active) {
          setQrResult({ uri: upiUri, dataUrl: url });
        }
      } catch {
        if (active) {
          setQrResult({ uri: upiUri, dataUrl: '' });
        }
      }
    };

    void generateQr();
    return () => {
      active = false;
    };
  }, [upiUri]);

  const copyUpi = () => {
    navigator.clipboard.writeText(cleanUpi);
    setCopied(true);
    toast.success(`Copied UPI ID: ${cleanUpi}`);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="rounded-2xl border border-slate-700/80 bg-[#0D1322] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-bold text-cyan-200">
          <IndianRupee className="h-3.5 w-3.5 text-cyan-300" />
          <span>
            ₹{safeAmount} &rarr; +{safeAmount} AR Tokens
          </span>
        </div>
        <Badge variant="success" className="text-[11px]">
          <QrCode className="h-3 w-3" /> UPI QR
        </Badge>
      </div>

      <div className="flex flex-col items-center">
        <div className="relative flex h-[230px] w-[230px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-3">
          <AnimatePresence mode="wait">
            {generating || !qrDataUrl ? (
              <motion.div
                key="qr-loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-xl bg-slate-100 p-4 text-center"
              >
                <RefreshCw className="h-6 w-6 animate-spin text-slate-700" />
                <div className="w-full space-y-1.5">
                  <p className="text-xs font-bold text-slate-800">
                    Generating QR for ₹{safeAmount}
                  </p>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <motion.div
                      initial={{ x: '-100%' }}
                      animate={{ x: '100%' }}
                      transition={{ duration: 0.75, repeat: Infinity, ease: 'easeInOut' }}
                      className="h-full w-1/2 rounded-full bg-emerald-500"
                    />
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key={`${safeAmount}-${cleanUpi}`}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="relative flex h-full w-full items-center justify-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrDataUrl}
                  alt={`UPI QR to pay ₹${safeAmount} to ${cleanUpi}`}
                  className="h-full w-full rounded-lg object-contain"
                />
                <div className="pointer-events-none absolute flex h-9 w-9 items-center justify-center rounded-lg border-2 border-white bg-[#0B1120]">
                  <span className="font-display text-xs font-black tracking-tight text-cyan-300">
                    AR
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="mt-3.5 w-full space-y-2.5">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-slate-900/90 px-3 py-2 text-xs">
            <span className="truncate font-mono text-slate-200">{cleanUpi}</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={copyUpi}
              className="h-7 shrink-0 px-2 text-slate-200 hover:bg-slate-800"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>

          <a
            href={upiUri}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 active:scale-[0.98]"
          >
            <span>Pay ₹{safeAmount} via UPI App</span>
            <ExternalLink className="h-4 w-4" />
          </a>

          <p className="text-center text-[11px] leading-relaxed text-slate-400">
            Scan QR in GPay, PhonePe, Paytm or BHIM &bull; Enter 12-digit UTR &amp; confirm.
          </p>
        </div>
      </div>
    </div>
  );
}
