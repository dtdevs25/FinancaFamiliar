import { useState } from "react";
import type { Income, IncomeSource } from "@shared/schema";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DollarSign, Wallet } from "lucide-react";
import { useLocation } from "wouter";

interface IncomePanelProps {
  incomes: Income[];
  currentDate: Date;
  onAddIncome: () => void;
}

export default function IncomePanel({ incomes, currentDate, onAddIncome }: IncomePanelProps) {
  const { user } = useAuth();
  const [, setLocation] = useLocation();

  const { data: sources = [] } = useQuery<IncomeSource[]>({
    queryKey: [`/api/income-sources`],
    enabled: !!user,
  });

  const formatCurrency = (amount: string) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(parseFloat(amount));
  };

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

  // Calculate total monthly income (Recurring + One-time in current month)
  const totalMonthlyIncome = incomes
    .filter(i => i.isRecurring !== false || isSameMonth(String(i.date)))
    .reduce((sum, income) => sum + Number(income.amount), 0);

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden h-full">
      <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 dark:bg-green-900/20 rounded-lg">
              <DollarSign className="w-5 h-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Receitas</h3>
              <p className="text-sm text-gray-600 dark:text-gray-400">Receitas do Mês: {formatCurrency(String(totalMonthlyIncome))}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setLocation("/receitas")}
            className="flex items-center gap-2"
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
                className="rounded-lg p-4 border-l-4 bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 transition-colors"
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
        </div>

        {incomes.length === 0 && (
          <div className="text-center py-4 text-muted-foreground">
            Nenhuma receita cadastrada.
          </div>
        )}
      </div>
    </div>
  );
}
