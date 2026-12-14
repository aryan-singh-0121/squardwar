export const SQUAD_WAR_UPI_ID = 'amarmgr229-2@okhdfcbank';
export const SQUAD_WAR_UPI_NAME = 'Squad War';

export const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;

export function isValidUpiId(upi: string | null | undefined): boolean {
  return Boolean(upi && UPI_ID_REGEX.test(upi.trim()));
}

export function buildUpiPaymentUri({
  amountInr,
  note = 'Squad War AR-Token',
  upiId = SQUAD_WAR_UPI_ID,
}: {
  amountInr: number;
  note?: string;
  upiId?: string;
}): string {
  const safeAmount = Math.max(1, Math.round(amountInr));
  const cleanUpi = isValidUpiId(upiId) ? upiId.trim() : SQUAD_WAR_UPI_ID;
  const params = new URLSearchParams({
    pa: cleanUpi,
    pn: SQUAD_WAR_UPI_NAME,
    am: String(safeAmount),
    cu: 'INR',
    tn: note.slice(0, 60),
  });
  return `upi://pay?${params.toString()}`;
}
