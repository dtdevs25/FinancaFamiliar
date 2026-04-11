import { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, AreaChart, Area, LineChart, Line } from 'recharts';
import { useLocation } from 'wouter';
import { useToast } from '@/hooks/use-toast';
import { TrendingUp, DollarSign, PieChart as PieChartIcon, Activity } from "lucide-react";

interface ChartsSectionProps {
  data: {
    categoryBreakdown: Array<{
      id: string;
      name: string;
      color: string;
      totalAmount: number;
      percentage: number;
    }>;
    monthlyIncome: number;
    monthlyExpenses: number;
    monthlyHistory: Array<{
      month: string;
      receitas: number;
      despesas: number;
      economia: number;
    }>;
  };
}

export default function ChartsSection({ data }: ChartsSectionProps) {
  const [activePieIndex, setActivePieIndex] = useState<number | null>(null);
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const monthlyTrendData = data.monthlyHistory || [];

  // Brand consistent colors with gold as primary
  const CHART_COLORS = ['#d4af37', '#10B981', '#3B82F6', '#EF4444', '#8B5CF6', '#06B6D4', '#EC4899'];
  
  const pieData = data.categoryBreakdown.map((category, index) => ({
    ...category,
    color: (category.color && category.color !== '#000000' && category.color !== '#000')
      ? category.color
      : CHART_COLORS[parseInt(category.id || index.toString(), 10) % CHART_COLORS.length],
    value: category.totalAmount
  })).filter(item => item.value > 0);

  const totalPieValue = pieData.reduce((acc, item) => acc + item.value, 0);
  const activePieEntry = activePieIndex !== null ? pieData[activePieIndex] : null;

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 0
    }).format(value);
  };

  const handleChartClick = (data: any, chartType: string) => {
    if (chartType === 'categoria') {
      setLocation('/relatorios');
    } else if (chartType === 'mensal') {
      setLocation('/calendario');
    }
  };

  const handlePieClick = (data: any) => {
    setLocation('/relatorios');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
      {/* Monthly Trend Chart */}
      <div className="lg:col-span-2 glass animate-in overflow-hidden flex flex-col" style={{ animationDelay: '400ms' }}>
        <div className="px-6 py-5 border-b border-border/50 bg-gradient-to-r from-background to-secondary/5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-primary/10 rounded-xl text-primary">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">Evolução Financeira</h3>
              <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-tight">Análise de Receitas vs Despesas</p>
            </div>
          </div>
        </div>

        <div className="p-6 flex-1">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyTrendData}
                onClick={(data: any) => handleChartClick(data, 'mensal')}
                style={{ cursor: 'pointer' }}
                margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorReceitas" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--success)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--success)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorGastos" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--destructive)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--destructive)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" opacity={0.5} />
                <XAxis
                  dataKey="month"
                  stroke="var(--muted-foreground)"
                  fontSize={10}
                  fontWeight={600}
                  tickLine={false}
                  axisLine={false}
                  dy={10}
                />
                <YAxis
                  stroke="var(--muted-foreground)"
                  tickFormatter={(val) => `R$ ${val/1000}k`}
                  fontSize={10}
                  fontWeight={600}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ stroke: 'var(--primary)', strokeWidth: 1, strokeDasharray: '4 4' }}
                  contentStyle={{
                    backgroundColor: 'var(--card)',
                    borderRadius: '12px',
                    border: '1px solid var(--border)',
                    boxShadow: 'var(--shadow-lg)',
                    padding: '12px'
                  }}
                  itemStyle={{ fontSize: '12px', fontWeight: 600, padding: '2px 0' }}
                  labelStyle={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', marginBottom: '8px', opacity: 0.6 }}
                  formatter={(value: number) => [formatCurrency(value), '']}
                />
                <Area
                  type="monotone"
                  dataKey="receitas"
                  stroke="var(--success)"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorReceitas)"
                  name="Receitas"
                  animationDuration={1500}
                />
                <Area
                  type="monotone"
                  dataKey="despesas"
                  stroke="var(--destructive)"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorGastos)"
                  name="Despesas"
                  animationDuration={1500}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Pie Chart */}
      <div className="glass animate-in overflow-hidden flex flex-col" style={{ animationDelay: '500ms' }}>
        <div className="px-6 py-5 border-b border-border/50 bg-gradient-to-r from-background to-secondary/5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-primary/10 rounded-xl text-primary">
              <PieChartIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">Categorias</h3>
              <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-tight">Distribuição de Gastos</p>
            </div>
          </div>
        </div>

        <div className="p-6 flex-1 flex flex-col justify-center">
          {pieData.length > 0 ? (
            <div className="h-72 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={70}
                    outerRadius={100}
                    paddingAngle={8}
                    dataKey="value"
                    onClick={handlePieClick}
                    onMouseEnter={(_, index) => setActivePieIndex(index)}
                    onMouseLeave={() => setActivePieIndex(null)}
                    style={{ cursor: 'pointer' }}
                  >
                    {pieData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={entry.color}
                        stroke="transparent"
                        className="transition-all duration-300"
                        style={{
                          filter: activePieIndex === index ? 'brightness(1.1) drop-shadow(0 0 8px rgba(0,0,0,0.1))' : 'none',
                          opacity: activePieIndex === null || activePieIndex === index ? 1 : 0.6
                        }}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<></>} />
                </PieChart>
              </ResponsiveContainer>

              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none">
                {activePieEntry ? (
                  <div className="animate-in fade-in zoom-in-95 duration-200">
                    <p className="text-[10px] font-extrabold text-primary uppercase tracking-widest leading-none mb-1">
                      {activePieEntry.name}
                    </p>
                    <p className="text-lg font-black text-foreground leading-none">
                      {formatCurrency(activePieEntry.value)}
                    </p>
                    <p className="text-[10px] font-bold text-muted-foreground mt-1">
                      {activePieEntry.percentage.toFixed(1)}% do total
                    </p>
                  </div>
                ) : (
                  <div className="animate-in fade-in duration-300">
                    <p className="text-[10px] font-extrabold text-muted-foreground uppercase tracking-widest leading-none mb-1">
                      Total Gasto
                    </p>
                    <p className="text-xl font-black text-foreground leading-none">
                      {formatCurrency(totalPieValue)}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-muted-foreground">
              <p className="text-sm font-medium">Nenhum dado disponível</p>
            </div>
          )}
          
          {/* Custom Legend */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {pieData.slice(0, 4).map((item, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-[10px] font-bold truncate text-muted-foreground uppercase">{item.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
