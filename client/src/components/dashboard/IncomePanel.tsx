import type { Bill, Income, IncomeSource } from "@shared/schema";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DollarSign, Utensils } from "lucide-react";
import { useLocation } from "wouter";
import { formatCurrency } from "@/lib/utils";

interface IncomePanelProps {
  incomes: Income[];
  bills?: Bill[];
  currentDate: Date;
  onAddIncome: () => void;
}

export default function IncomePanel({ incomes, bills = [], currentDate, onAddIncome }: IncomePanelProps) {
  const { user } = useAuth();
  const [, setLocation] = useLocation();

  const { data: sources = [] } = useQuery<IncomeSource[]>({
    queryKey: [`/api/income-sources`],
    enabled: !!user,
  });



  const isSameMonth = (dateVal: string | Date | null) => {
    if (!dateVal) return false;
    try {
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return false;
      // Get reference year/month from currentDate (which is the selected month)
      const refMonth = currentDate.getMonth();
      const refYear = currentDate.getFullYear();

      // Use UTC comparison to match backend and be consistent with serialized dates
      return d.getUTCMonth() === refMonth && d.getUTCFullYear() === refYear;
    } catch (e) {
      return false;
    }
  };

  // VR / Benefit cards (monthly deposit enters as income; ocultar se zerado/removido neste mês)
  const getBenefitDeposit = (card: Bill) =>
    Number((card as any).depositedAmount ?? card.amount ?? 0);
  const benefitCards = bills.filter(
    (b) => b.isCreditCard && b.cardType === "benefit" && getBenefitDeposit(b) > 0
  );
  const benefitCardsTotal = benefitCards.reduce((sum, card) => sum + getBenefitDeposit(card), 0);

  // Calculate total monthly income (Recurring + One-time in current month + VR deposits)
  const totalMonthlyIncome =
    incomes
      .filter(i => i.isRecurring !== false || isSameMonth(String(i.date)))
      .reduce((sum, income) => sum + Number(income.amount), 0) + benefitCardsTotal;

  return (
    <div className="glass animate-in overflow-hidden h-full flex flex-col rounded-3xl" style={{ animationDelay: '600ms' }}>
      <div className="px-6 py-5 border-b border-border/50 bg-emerald-500/10 transition-colors">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-500 rounded-2xl text-white shadow-lg shadow-emerald-500/20">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Receitas</h3>
              <p className="text-lg font-black text-foreground">{formatCurrency(String(totalMonthlyIncome))}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setLocation("/receitas")}
            className="flex items-center gap-2 font-bold hover:bg-emerald-500/10 hover:text-emerald-600 transition-all"
          >
            Ver Detalhes
          </Button>
        </div>
      </div>

      <div className="p-6">
        <div className="grid grid-cols-1 gap-4">
          {/* Active Sources Summary */}
          {sources.filter(s => s.isActive).map((source) => {
            // Filter recurring OR one-time incomes for this source in current month
            const sourceIncomes = incomes.filter(i =>
              i.incomeSourceId === source.id &&
              (i.isRecurring !== false || isSameMonth(String(i.date)))
            );
            const sourceTotal = sourceIncomes.reduce((sum, i) => sum + Number(i.amount), 0);

            if (sourceTotal === 0 && sourceIncomes.length === 0) return null;

            return (
              <div
                key={source.id}
                className="rounded-lg p-4 border-l-4 bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800/80 transition-colors"
                style={{ borderLeftColor: source.color }}
              >
                <div className="flex items-center justify-between mb-2">
                  <p className="font-medium text-gray-700 dark:text-gray-300 truncate pr-2" title={source.name}>
                    {source.name}
                  </p>
                  <Badge variant="outline" className="text-[10px] shrink-0" style={{ borderColor: source.color, color: source.color }}>
                    {sourceIncomes.length} item(s)
                  </Badge>
                </div>
                <p className="text-xl font-bold truncate" style={{ color: source.color }}>
                  {formatCurrency(String(sourceTotal))}
                </p>
              </div>
            );
          })}

          {/* VR / Benefit Cards */}
          {benefitCards.map((card) => {
            const deposit = getBenefitDeposit(card);
            const remaining = (card as any).remainingBalance;
            return (
              <div
                key={`vr-${card.id}`}
                onClick={() => setLocation("/receitas")}
                title={`Vale / Benefício — entra todo dia ${card.dueDay ?? "-"}. Clique para ver detalhes em Receitas.`}
                className="rounded-lg p-4 border-l-4 border-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/15 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between mb-2 gap-2">
                  <p className="font-medium text-gray-700 dark:text-gray-200 truncate flex items-center gap-1.5" title={card.name}>
                    <Utensils className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">{card.name}</span>
                  </p>
                  <Badge variant="outline" className="text-[10px] shrink-0 border-emerald-500/50 text-emerald-400">
                    VR • Dia {card.dueDay ?? "-"}
                  </Badge>
                </div>
                <p className="text-xl font-bold truncate text-emerald-400">
                  {formatCurrency(String(deposit))}
                </p>
                {typeof remaining === "number" && (
                  <p className="text-[11px] text-emerald-300/75 mt-1">
                    Saldo livre: {formatCurrency(String(remaining))}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {incomes.length === 0 && benefitCards.length === 0 && (
          <div className="text-center py-4 text-muted-foreground">
            Nenhuma receita cadastrada.
          </div>
        )}
      </div>
    </div>
  );
}
