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
      color: "var(--success)",
      bgColor: "bg-success/10",
      testId: "monthly-income"
    },
    {
      title: "Gastos do Mês",
      value: formatCurrency(data.monthlyExpenses),
      icon: CreditCard,
      trend: "+2.1%",
      trendUp: false,
      color: "var(--destructive)",
      bgColor: "bg-destructive/10",
      testId: "monthly-expenses"
    },
    {
      title: "Saldo Mensal",
      value: formatCurrency(data.monthlyBalance),
      icon: Wallet,
      trend: "+12.3%",
      trendUp: true,
      color: "var(--primary)",
      bgColor: "bg-primary/10",
      testId: "monthly-balance"
    },
    {
      title: "Pendências",
      value: `${data.upcomingBills} contas`,
      icon: Clock,
      trend: "Próximos 7 dias",
      trendUp: null,
      color: "hsl(38, 92%, 50%)",
      bgColor: "bg-warning/10",
      testId: "upcoming-bills"
    }
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
      {cards.map((card, index) => (
        <div 
          key={index} 
          className="glass animate-in group border-none shadow-sm hover:shadow-xl transition-all duration-500 overflow-hidden relative"
          style={{ animationDelay: `${index * 100}ms` }}
        >
          {/* Subtle top indicator */}
          <div 
            className="absolute top-0 left-0 right-0 h-1" 
            style={{ backgroundColor: card.color }}
          />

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
                className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-500 group-hover:scale-110 group-hover:rotate-3 ${card.bgColor}`}
                style={{ color: card.color }}
              >
                <card.icon size={22} strokeWidth={2.5} />
              </div>
            </div>
            
            <div className="mt-4 flex items-center gap-1.5">
              {card.trendUp !== null && (
                <span className={`flex items-center text-[10px] font-black px-2 py-0.5 rounded-lg ${card.trendUp ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-rose-500/15 text-rose-600 dark:text-rose-400"}`}>
                  {card.trendUp ? <ArrowUpRight size={10} className="mr-0.5" /> : <ArrowDownRight size={10} className="mr-0.5" />}
                  {card.trend}
                </span>
              )}
              {card.trendUp === null && (
                 <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-muted text-muted-foreground uppercase tracking-tight">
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
