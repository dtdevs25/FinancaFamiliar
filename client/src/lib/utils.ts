import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(value: number | string) {
  const amount = typeof value === 'string' ? parseFloat(value) : value;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(amount || 0);
}

export interface InstallmentProgress {
  current: number;
  total: number;
  paidCount: number;
  remainingCount: number;
  remainingAmount: number;
  totalAmount: number;
  percentPaid: number;
}

export function getInstallmentProgress(bill: any, allBills: any[] = []): InstallmentProgress | null {
  const total = Number(bill?.totalInstallments || 0);
  const isInst = Boolean(bill?.isInstallment || total > 1);
  if (!isInst || total <= 1) return null;

  const current = Number(bill?.currentInstallment || 1);
  const amount = Number(bill?.amount || 0);

  const siblings = Array.isArray(allBills)
    ? allBills.filter(
        (b) =>
          (b?.isInstallment || Number(b?.totalInstallments || 0) > 1) &&
          b?.name === bill?.name &&
          Number(b?.totalInstallments || 0) === total
      )
    : [];

  const paidCount =
    siblings.length > 0
      ? siblings.filter((b) => Boolean(b?.isPaid)).length
      : bill?.isPaid
      ? 1
      : 0;

  const remainingCount = Math.max(0, total - paidCount);
  const remainingAmount =
    siblings.length > 0
      ? siblings.filter((b) => !b?.isPaid).reduce((sum, b) => sum + Number(b?.amount || 0), 0)
      : remainingCount * amount;

  const totalAmount =
    siblings.length > 0
      ? siblings.reduce((sum, b) => sum + Number(b?.amount || 0), 0)
      : Number(bill?.originalAmount || total * amount);

  return {
    current,
    total,
    paidCount,
    remainingCount,
    remainingAmount,
    totalAmount,
    percentPaid: total > 0 ? Math.round((paidCount / total) * 100) : 0,
  };
}
