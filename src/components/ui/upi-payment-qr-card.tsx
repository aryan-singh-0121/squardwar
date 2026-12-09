'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AnimatePresence, motion } from 'framer-motion';
import { Copy, Check, QrCode, Smartphone, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { buildUpiPaymentUri, SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function UpiPaymentQrCard({
  amountInr,
  note = 'Squad War A-Token',
  upiId = SQUAD_WAR_UPI_ID,
  customAdminQrUrl,
}: {
  amountInr: number;
  note?: string;
  upiId?: string;
  customAdminQrUrl?: string | null;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const safeAmount = Math.max(1, Math.round(Number(amountInr) || 0));
  const upiUri = buildUpiPaymentUri({ amountInr: safeAmount, note, upiId });

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#08090F',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [upiUri]);

  const copyUpi = () => {
    navigator.clipboard.writeText(upiId);
    setCopied(true);
    toast.success(`UPI ID copied: ${upiId}`);
    setTimeout(() => setCopied(false), 1800);
  };

  // Prefer dynamic QR for exact amount unless custom non-default QR photo was uploaded by admin
  const isDefaultSvg = !customAdminQrUrl || customAdminQrUrl.includes('/images/qr/arenax-upi-qr.svg');
  const displayQr = !isDefaultSvg && customAdminQrUrl ? customAdminQrUrl : qrDataUrl;

  return (
    <div className="ax-ff-frame ax-ff-ember-glow relative overflow-hidden rounded-2xl p-4 text-center">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <motion.div
          key={`badge-${safeAmount}`}
          initial={{ scale: 0.88, opacity: 0.5 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25 }}
        >
          <Badge variant="warning" className="font-mono text-[11px]">
            <QrCode className="mr-1 h-3.5 w-3.5" />
            PAY ₹{safeAmount} &rarr; +{safeAmount} A TOKENS
          </Badge>
        </motion.div>
        <Badge variant="success" className="font-mono text-[10px]">
          <ShieldCheck className="mr-1 h-3 w-3" />
          ADMIN &amp; EMAIL VERIFY
        </Badge>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={safeAmount}
          initial={{ scale: 0.84, opacity: 0, rotateX: 14 }}
          animate={{ scale: 1, opacity: 1, rotateX: 0 }}
          exit={{ scale: 0.9, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 22 }}
          className="relative mx-auto w-fit overflow-hidden rounded-2xl border-2 border-amber-400/80 bg-white p-2.5 shadow-[0_0_38px_rgba(255,184,0,0.36)]"
        >
          {displayQr ? (
            <img
              src={displayQr}
              alt={`Pay ₹${safeAmount} to ${upiId}`}
              className="h-44 w-44 object-contain sm:h-48 sm:w-48"
            />
          ) : (
            <div className="flex h-44 w-44 items-center justify-center bg-slate-100 text-xs font-semibold text-slate-700">
              Generating UPI QR...
            </div>
          )}

          {/* Burst pulse ring on amount update */}
          <motion.div
            key={`ring-${safeAmount}`}
            initial={{ scale: 0.6, opacity: 0.85 }}
            animate={{ scale: 1.35, opacity: 0 }}
            transition={{ duration: 0.75, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0 rounded-2xl border-4 border-amber-400"
          />

          {/* Animated tactical scanner laser */}
          <motion.div
            aria-hidden="true"
            animate={{ y: [0, 176, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute top-2 right-2 left-2 h-0.5 bg-gradient-to-r from-transparent via-amber-500 to-transparent shadow-[0_0_10px_#FF7A00]"
          />
        </motion.div>
      </AnimatePresence>

      <motion.p
        key={`status-${safeAmount}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="mt-2.5 inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-300"
      >
        <Sparkles className="h-3 w-3 text-amber-400" />
        <span>Live QR ready for ₹{safeAmount}</span>
      </motion.p>

      <div className="mt-2.5 space-y-2">
        <div className="flex items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-950/85 px-3 py-2 text-xs">
          <span className="truncate font-mono font-bold text-amber-300">{upiId}</span>
          <button
            type="button"
            onClick={copyUpi}
            className="inline-flex cursor-pointer items-center gap-1 rounded bg-amber-400/15 px-2 py-0.5 font-semibold text-amber-200 hover:bg-amber-400/25"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <Button size="sm" variant="outline" asChild className="w-full border-amber-400/40 text-xs text-amber-200 hover:bg-amber-400/10">
          <a href={upiUri}>
            <Smartphone className="h-3.5 w-3.5" />
            <span>Pay ₹{safeAmount} Directly in GPay / PhonePe / Paytm</span>
          </a>
        </Button>
      </div>
    </div>
  );
}
