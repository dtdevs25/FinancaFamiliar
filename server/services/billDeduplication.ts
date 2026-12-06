import type { Bill } from "@shared/schema";

export function normalizeBillName(name: string): string {
  return (name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getBillYearMonth(bill: Pick<Bill, "dueDate" | "isRecurring" | "dueDay">): { year: number; month: number } | null {
  if (!bill.dueDate) return null;
  const datePart = String(bill.dueDate).split("T")[0];
  const [y, m] = datePart.split("-").map(Number);
  if (!y || !m) return null;
  return { year: y, month: m - 1 };
}

export interface BillCandidate {
  name: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  parentBillId?: number | null;
  currentInstallment?: number | null;
  totalInstallments?: number | null;
}

/**
 * Encontra uma despesa já existente no mesmo mês/ano que represente o mesmo lançamento
 * (mesmo cartão/destino + mesma parcela + nome normalizado igual ou muito próximo com mesmo valor).
 */
export function findDuplicateBill(existingBills: Bill[], candidate: BillCandidate): Bill | null {
  const [candYear, candMonth] = String(candidate.dueDate).split("T")[0].split("-").map(Number);
  if (!candYear || !candMonth) return null;
  const targetYear = candYear;
  const targetMonth = candMonth - 1;

  const candNorm = normalizeBillName(candidate.name);
  if (!candNorm) return null;

  const candParent = candidate.parentBillId ?? null;
  const candCurrInst = candidate.currentInstallment ?? null;
  const candTotalInst = candidate.totalInstallments ?? null;

  for (const existing of existingBills) {
    if (existing.isCreditCard) continue;

    // Mesmo destino (mesmo cartão/VR ou ambos avulsos)
    const existingParent = existing.parentBillId ?? null;
    if (existingParent !== candParent) continue;

    // Mesmo mês/ano
    const ym = getBillYearMonth(existing);
    if (!ym) {
      // Se for recorrente sem dueDate, checa apenas se o nome e valor batem
      if (!existing.isRecurring) continue;
    } else if (ym.year !== targetYear || ym.month !== targetMonth) {
      continue;
    }

    // Se ambos forem parcelados, compara também a parcela (evita confundir 1/10 com 2/10)
    if (candTotalInst && candTotalInst > 1 && existing.totalInstallments && existing.totalInstallments > 1) {
      if (
        existing.currentInstallment !== candCurrInst ||
        existing.totalInstallments !== candTotalInst
      ) {
        continue;
      }
    }

    const existNorm = normalizeBillName(existing.name);
    const sameAmount = Math.abs(Number(existing.amount || 0) - Number(candidate.amount || 0)) < 0.02;

    // Match 1: nome normalizado exatamente igual no mesmo mês/destino/parcela
    if (existNorm === candNorm) {
      return existing;
    }

    // Match 2: mesmo valor exato e um nome contém o outro (ex: "CPFL" vs "CPFL Energia")
    if (sameAmount && candNorm.length >= 4 && existNorm.length >= 4) {
      if (existNorm.includes(candNorm) || candNorm.includes(existNorm)) {
        return existing;
      }
    }
  }

  return null;
}
