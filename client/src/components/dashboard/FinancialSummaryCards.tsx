import { TrendingUp, CreditCard, Wallet, Clock, ArrowUpRight, ArrowDownRight, CheckCircle2 } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface FinancialSummaryCardsProps {
  data: {
    monthlyIncome: number;
    monthlyExpenses: number;
    monthlyBalance: number;
    upcomingBills: number;
    paidExpenses?: number;
    remainingExpenses?: number;
  };
}

export default function FinancialSummaryCards({ data }: FinancialSummaryCardsProps) {
  const paidExpenses = data.paidExpenses ?? 0;
  const remainingExpenses = data.remainingExpenses ?? Math.max(0, data.monthlyExpenses - paidExpenses);
  const totalForProgress = paidExpenses + remainingExpenses;
  const paidPercent = totalForProgress > 0 ? Math.round((paidExpenses / totalForProgress) * 100) : 0;
  const expenseRatio =
    data.monthlyIncome > 0
      ? Math.round((data.monthlyExpenses / data.monthlyIncome) * 100)
      : 0;

  const savingsRate =
    data.monthlyIncome > 0
      ? Math.round((data.monthlyBalance / data.monthlyIncome) * 100)
      : 0;

  const isPositiveBalance = data.monthlyBalance >= 0;

  const cards = [
    {
      title: "Receitas",
      value: formatCurrency(data.monthlyIncome),
      icon: TrendingUp,
      badge: data.monthlyIncome > 0 ? "Entradas no período" : "Sem receitas",
      badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
      badgeIcon: ArrowUpRight,
      sublabel: "Total previsto/recebido",
      gradient: "from-emerald-500/12 via-emerald-500/5 to-transparent",
      borderAccent: "border-[#d4af37]/35 hover:border-[#d4af37]/65",
      iconBg: "bg-gradient-to-br from-emerald-500 to-teal-600",
      valueClass: "text-foreground",
      testId: "monthly-income",
    },
    {
      title: "Despesas",
      value: formatCurrency(data.monthlyExpenses),
      icon: CreditCard,
      badge: remainingExpenses === 0 && totalForProgress > 0
        ? "Tudo pago ✓"
        : `Falta: ${formatCurrency(remainingExpenses)}`,
      badgeClass:
        remainingExpenses === 0 && totalForProgress > 0
          ? "bg-emerald-500/20 text-emerald-300"
          : "bg-[#d4af37]/20 text-[#f3d87d]",
      badgeIcon: ArrowDownRight,
      sublabel: `Pago: ${formatCurrency(paidExpenses)} (${paidPercent}%)`,
      progressPercent: totalForProgress > 0 ? paidPercent : undefined,
      gradient: "from-rose-500/12 via-rose-500/5 to-transparent",
      borderAccent: "border-[#d4af37]/35 hover:border-[#d4af37]/65",
      iconBg: "bg-gradient-to-br from-rose-500 to-pink-600",
      valueClass: "text-foreground",
      testId: "monthly-expenses",
    },
    {
      title: "Saldo Líquido",
      value: formatCurrency(data.monthlyBalance),
      icon: Wallet,
      badge:
        data.monthlyIncome > 0
          ? `${savingsRate >= 0 ? "+" : ""}${savingsRate}% economia`
          : isPositiveBalance
          ? "Positivo"
          : "Negativo",
      badgeClass: isPositiveBalance
        ? "bg-[#d4af37]/20 text-[#f3d87d]"
        : "bg-rose-500/20 text-rose-300",
      badgeIcon: isPositiveBalance ? ArrowUpRight : ArrowDownRight,
      sublabel: isPositiveBalance ? "Saldo disponível" : "Déficit no período",
      gradient: isPositiveBalance
        ? "from-[#d4af37]/15 via-purple-500/10 to-transparent"
        : "from-rose-500/15 via-orange-500/5 to-transparent",
      borderAccent: isPositiveBalance ? "border-[#d4af37]/45 hover:border-[#d4af37]/75" : "border-[#d4af37]/35 hover:border-rose-400/60",
      iconBg: isPositiveBalance
        ? "bg-gradient-to-br from-[#b8860b] via-[#d4af37] to-[#9a6f07]"
        : "bg-gradient-to-br from-rose-600 to-red-700",
      valueClass: isPositiveBalance
        ? "text-foreground"
        : "text-rose-600 dark:text-rose-400",
      testId: "monthly-balance",
    },
    {
      title: "Vencimentos",
      value:
        data.upcomingBills === 0
          ? "Tudo em dia"
          : `${data.upcomingBills} ${data.upcomingBills === 1 ? "conta" : "contas"}`,
      icon: data.upcomingBills === 0 ? CheckCircle2 : Clock,
      badge: data.upcomingBills === 0 ? "Sem pendências" : "Próximos 7 dias",
      badgeClass:
        data.upcomingBills === 0
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
      badgeIcon: null,
      sublabel: data.upcomingBills === 0 ? "Nenhuma conta urgente" : "A vencer em breve",
      gradient: "from-sky-500/12 via-sky-500/5 to-transparent",
      borderAccent: "border-[#d4af37]/35 hover:border-[#d4af37]/65",
      iconBg:
        data.upcomingBills === 0
          ? "bg-gradient-to-br from-emerald-500 to-green-600"
          : "bg-gradient-to-br from-sky-500 to-indigo-600",
      valueClass: "text-foreground",
      testId: "upcoming-bills",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
      {cards.map((card, index) => {
        const BadgeIcon = card.badgeIcon;
        return (
          <div
            key={card.testId}
            className={`glass group relative overflow-hidden rounded-3xl border ${card.borderAccent} bg-gradient-to-br ${card.gradient} shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-300`}
            style={{ animationDelay: `${index * 60}ms` }}
          >
            <div className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {card.title}
                  </p>
                  <p
                    className={`text-2xl font-extrabold tracking-tight tabular-nums truncate ${card.valueClass}`}
                    data-testid={card.testId}
                  >
                    {card.value}
                  </p>
                </div>
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105 shadow-md ${card.iconBg}`}
                >
                  <card.icon size={20} strokeWidth={2.25} className="text-white" />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full tabular-nums ${card.badgeClass}`}
                >
                  {BadgeIcon && <BadgeIcon size={12} />}
                  {card.badge}
                </span>
                <span className="text-[11px] text-muted-foreground font-medium tabular-nums">
                  {card.sublabel}
                </span>
              </div>
              {"progressPercent" in card && typeof card.progressPercent === "number" && (
                <div className="mt-3 h-1.5 w-full rounded-full bg-[#0e051d]/90 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-emerald-400 transition-all duration-500"
                    style={{ width: `${card.progressPercent}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
