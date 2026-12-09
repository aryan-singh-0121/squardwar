export const SQUAD_WAR_UPI_ID = 'amarmgr229-2@okhdfcbank';
export const SQUAD_WAR_UPI_NAME = 'Squad War';

export function buildUpiPaymentUri({
  amountInr,
  note = 'Squad War A-Token',
  upiId = SQUAD_WAR_UPI_ID,
}: {
  amountInr: number;
  note?: string;
  upiId?: string;
}): string {
  const safeAmount = Math.max(1, Math.round(amountInr));
  const params = new URLSearchParams({
    pa: upiId,
    pn: SQUAD_WAR_UPI_NAME,
    am: String(safeAmount),
    cu: 'INR',
    tn: note.slice(0, 60),
  });
  return `upi://pay?${params.toString()}`;
}
