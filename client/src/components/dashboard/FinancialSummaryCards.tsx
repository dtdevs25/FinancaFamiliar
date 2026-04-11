import { TrendingUp, CreditCard, Wallet, Clock, ArrowUpRight, ArrowDownRight } from "lucide-react";

interface FinancialSummaryCardsProps {
  data: {
    monthlyIncome: number;
    monthlyExpenses: number;
    monthlyBalance: number;
    upcomingBills: number;
  };
}

export default function FinancialSummaryCards({ data }: FinancialSummaryCardsProps) {
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(amount);
  };

  const cards = [
    {
      title: "Receitas do Mês",
      value: formatCurrency(data.monthlyIncome),
      icon: TrendingUp,
      trend: "+5.2%",
      trendUp: true,
      gradient: "from-emerald-500/10 to-emerald-500/5",
      iconBg: "bg-emerald-500",
      textColor: "text-emerald-600 dark:text-emerald-400",
      testId: "monthly-income"
    },
    {
      title: "Gastos do Mês",
      value: formatCurrency(data.monthlyExpenses),
      icon: CreditCard,
      trend: "+2.1%",
      trendUp: false,
      gradient: "from-rose-500/10 to-rose-500/5",
      iconBg: "bg-rose-500",
      textColor: "text-rose-600 dark:text-rose-400",
      testId: "monthly-expenses"
    },
    {
      title: "Saldo Mensal",
      value: formatCurrency(data.monthlyBalance),
      icon: Wallet,
      trend: "+12.3%",
      trendUp: true,
      gradient: "from-amber-500/10 to-amber-500/5",
      iconBg: "bg-amber-500",
      textColor: "text-amber-600 dark:text-amber-400",
      testId: "monthly-balance"
    },
    {
      title: "Pendências",
      value: `${data.upcomingBills} contas`,
      icon: Clock,
      trend: "Próximos 7 dias",
      trendUp: null,
      gradient: "from-sky-500/10 to-sky-500/5",
      iconBg: "bg-sky-500",
      textColor: "text-sky-600 dark:text-sky-400",
      testId: "upcoming-bills"
    }
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
      {cards.map((card, index) => (
        <div 
          key={index} 
          className={`glass animate-in group border-none shadow-sm hover:shadow-xl transition-all duration-500 overflow-hidden relative bg-gradient-to-br ${card.gradient}`}
          style={{ animationDelay: `${index * 100}ms` }}
        >
          <div className="p-6">
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                {card.title !== "Receitas do Mês" && (
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/80">{card.title}</p>
                )}
                <p className={`${card.title === "Receitas do Mês" ? "text-3xl mt-2" : "text-2xl"} font-black tracking-tight text-foreground`} data-testid={card.testId}>
                  {card.value}
                </p>
              </div>
              <div 
                className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-500 group-hover:scale-110 group-hover:rotate-3 shadow-lg shadow-black/5 ${card.iconBg}`}
              >
                <card.icon size={22} strokeWidth={2.5} className="text-white" />
              </div>
            </div>
            
            <div className="mt-4 flex items-center gap-1.5">
              {card.trendUp !== null && (
                <span className={`flex items-center text-[10px] font-black px-2 py-0.5 rounded-lg ${card.trendUp ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400" : "bg-rose-500/20 text-rose-600 dark:text-rose-400"}`}>
                  {card.trendUp ? <ArrowUpRight size={10} className="mr-0.5" /> : <ArrowDownRight size={10} className="mr-0.5" />}
                  {card.trend}
                </span>
              )}
              {card.trendUp === null && (
                 <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-sky-500/20 text-sky-600 dark:text-sky-400 uppercase tracking-tight">
                   {card.trend}
                 </span>
              )}
              <span className="text-[10px] text-muted-foreground font-bold italic opacity-60">vs anterior</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
