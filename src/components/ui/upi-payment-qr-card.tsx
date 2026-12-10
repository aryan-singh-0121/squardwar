'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  Check,
  Copy,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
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
  const [isGenerating, setIsGenerating] = useState<boolean>(true);
  const [copied, setCopied] = useState(false);

  const safeAmount = Math.max(1, Math.round(Number(amountInr) || 0));
  const upiUri = buildUpiPaymentUri({ amountInr: safeAmount, note, upiId });

  useEffect(() => {
    let active = true;
    const minAnimTimer = new Promise((resolve) => setTimeout(resolve, 260));
    const genPromise = QRCode.toDataURL(upiUri, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#060913',
        light: '#FFFFFF',
      },
    });

    const startTimer = setTimeout(() => {
      if (active) setIsGenerating(true);
    }, 0);

    Promise.all([genPromise, minAnimTimer])
      .then(([url]) => {
        if (active) {
          setQrDataUrl(url);
          setIsGenerating(false);
        }
      })
      .catch(() => {
        if (active) setIsGenerating(false);
      });

    return () => {
      active = false;
      clearTimeout(startTimer);
    };
  }, [upiUri]);

  const copyUpi = () => {
    navigator.clipboard.writeText(upiId);
    setCopied(true);
    toast.success(`UPI ID copied: ${upiId}`);
    setTimeout(() => setCopied(false), 1800);
  };

  // Prefer dynamic high-DPI QR generated directly from UPI ID + exact amount
  const isDefaultSvg = !customAdminQrUrl || customAdminQrUrl.includes('/images/qr/arenax-upi-qr.svg');
  const displayQr = !isDefaultSvg && customAdminQrUrl ? customAdminQrUrl : qrDataUrl;

  return (
    <div className="ax-ff-frame ax-ff-ember-glow relative overflow-hidden rounded-2xl p-4 sm:p-5 text-center">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <motion.div
          key={`badge-${safeAmount}`}
          initial={{ scale: 0.9, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25 }}
        >
          <Badge variant="warning" className="font-mono text-[11px]">
            <QrCode className="mr-1 h-3.5 w-3.5" />
            ₹{safeAmount} &rarr; +{safeAmount} A TOKENS
          </Badge>
        </motion.div>
        <Badge variant="success" className="font-mono text-[10px]">
          <ShieldCheck className="mr-1 h-3 w-3" />
          VERIFIED UPI QR
        </Badge>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={safeAmount}
          initial={{ scale: 0.88, opacity: 0, rotateX: 10 }}
          animate={{ scale: 1, opacity: 1, rotateX: 0 }}
          exit={{ scale: 0.92, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 22 }}
          className="relative mx-auto w-fit overflow-hidden rounded-2xl border-2 border-amber-400/85 bg-white p-3 shadow-[0_0_42px_rgba(255,184,0,0.34)]"
        >
          <div className="relative h-52 w-52 sm:h-56 sm:w-56">
            {displayQr ? (
              <img
                src={displayQr}
                alt={`Pay ₹${safeAmount} to ${upiId}`}
                width={512}
                height={512}
                style={{ imageRendering: 'pixelated' }}
                className={`h-full w-full object-contain transition-opacity duration-200 ${
                  isGenerating ? 'opacity-25 blur-[2px]' : 'opacity-100'
                }`}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-xl bg-slate-100 text-xs font-semibold text-slate-700">
                Generating UPI QR...
              </div>
            )}

            {/* Center Animated 'A' Token Emblem (safe with errorCorrectionLevel 'H') */}
            {!isGenerating && displayQr && (
              <motion.div
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: [1, 1.07, 1], opacity: 1 }}
                transition={{
                  scale: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' },
                  opacity: { duration: 0.25 },
                }}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-white bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 shadow-[0_0_18px_rgba(255,140,0,0.75)] ring-2 ring-amber-400/70">
                  <motion.span
                    animate={{ rotateY: [0, 360] }}
                    transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
                    className="font-display text-xl font-black tracking-tight text-slate-950 select-none"
                  >
                    A
                  </motion.span>
                </div>
              </motion.div>
            )}

            {/* Dynamic QR Generating Overlay */}
            <AnimatePresence>
              {isGenerating && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-slate-950/70 backdrop-blur-[1px]"
                >
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-amber-400 bg-amber-400/20 font-display text-xl font-black text-amber-300 shadow-[0_0_24px_rgba(255,184,0,0.65)]"
                  >
                    A
                  </motion.div>
                  <span className="font-mono text-[11px] font-bold tracking-wider text-amber-200">
                    Generating ₹{safeAmount} QR...
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Burst pulse ring on amount update */}
          <motion.div
            key={`ring-${safeAmount}`}
            initial={{ scale: 0.65, opacity: 0.85 }}
            animate={{ scale: 1.32, opacity: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0 rounded-2xl border-4 border-amber-400"
          />

          {/* Subtle laser scan beam */}
          <motion.div
            aria-hidden="true"
            animate={{ y: [0, 212, 0] }}
            transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute top-3 right-3 left-3 h-0.5 bg-gradient-to-r from-transparent via-amber-500 to-transparent shadow-[0_0_10px_#FF7A00]"
          />
        </motion.div>
      </AnimatePresence>

      <motion.p
        key={`status-${safeAmount}-${isGenerating ? 'gen' : 'ready'}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="mt-3 inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-emerald-300"
      >
        <Sparkles className="h-3.5 w-3.5 text-amber-400" />
        <span>
          {isGenerating ? `Encoding ₹${safeAmount} UPI QR...` : `High-DPI QR ready for ₹${safeAmount}`}
        </span>
      </motion.p>

      <div className="mt-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/85 px-3 py-2 text-xs">
          <span className="truncate font-mono font-bold text-amber-300">{upiId}</span>
          <button
            type="button"
            onClick={copyUpi}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-amber-400/15 px-2.5 py-1 font-semibold text-amber-200 transition hover:bg-amber-400/25"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy UPI'}</span>
          </button>
        </div>

        <Button
          size="lg"
          asChild
          className="h-11 w-full gap-2 rounded-xl border-0 bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 text-sm font-extrabold text-slate-950 shadow-[0_8px_28px_-6px_rgba(255,184,0,0.6)] transition-transform hover:brightness-105 active:scale-[0.99]"
        >
          <a href={upiUri}>
            <Smartphone className="h-4 w-4 shrink-0" />
            <span>Pay ₹{safeAmount} Directly</span>
            <ArrowUpRight className="h-4 w-4 shrink-0" />
          </a>
        </Button>
        <p className="font-mono text-[10px] tracking-wide text-slate-400">
          Opens GPay &bull; PhonePe &bull; Paytm &bull; BHIM with ₹{safeAmount} prefilled
        </p>
      </div>
    </div>
  );
}
