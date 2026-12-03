import { useState } from "react";
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from "recharts";
import { useLocation } from "wouter";
import { PieChart as PieChartIcon, Activity, CalendarRange } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type ChartPeriod = "monthly" | "quarterly" | "semester" | "yearly";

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
  period: ChartPeriod;
  onPeriodChange: (period: ChartPeriod) => void;
  isUpdating?: boolean;
}

const PERIOD_LABELS: Record<ChartPeriod, string> = {
  monthly: "Mensal (6 meses)",
  quarterly: "Trimestral",
  semester: "Semestral",
  yearly: "Anual",
};

function formatCompactCurrency(value: number): string {
  if (value === 0) return "R$ 0";
  if (Math.abs(value) >= 1000) {
    const k = value / 1000;
    const formatted = Number.isInteger(k) ? k.toString() : k.toFixed(1).replace(".", ",");
    return `R$ ${formatted}k`;
  }
  return `R$ ${Math.round(value)}`;
}

function CustomAreaTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;

  const receitas = Number(payload.find((p: any) => p.dataKey === "receitas")?.value || 0);
  const despesas = Number(payload.find((p: any) => p.dataKey === "despesas")?.value || 0);
  const saldo = receitas - despesas;

  return (
    <div className="rounded-2xl border border-[#d4af37]/45 bg-[#16092b]/95 backdrop-blur-2xl px-4 py-3 shadow-[0_18px_40px_rgba(8,2,20,0.85)] min-w-[190px]">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[#f3d87d] mb-2 border-b border-purple-300/15 pb-1.5">
        {label}
      </p>
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-purple-200/80">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            Receitas
          </span>
          <span className="font-bold text-emerald-400 tabular-nums">{formatCurrency(receitas)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-purple-200/80">
            <span className="w-2 h-2 rounded-full bg-rose-400" />
            Despesas
          </span>
          <span className="font-bold text-rose-400 tabular-nums">{formatCurrency(despesas)}</span>
        </div>
        <div className="pt-1.5 mt-1.5 border-t border-purple-300/15 flex items-center justify-between gap-4">
          <span className="text-purple-100 font-semibold">Saldo</span>
          <span className={`font-extrabold tabular-nums ${saldo >= 0 ? "text-[#f3d87d]" : "text-rose-400"}`}>
            {saldo >= 0 ? "+" : ""}
            {formatCurrency(saldo)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function ChartsSection({ data, period, onPeriodChange, isUpdating = false }: ChartsSectionProps) {
  const [activePieIndex, setActivePieIndex] = useState<number | null>(null);
  const [, setLocation] = useLocation();

  const monthlyTrendData = data.monthlyHistory || [];

  // Paleta harmônica refinada (dourado -> roxo -> violeta -> azul -> esmeralda -> âmbar)
  const HARMONIC_PALETTE = [
    "#d4af37", // Dourado (principal)
    "#9333ea", // Roxo real
    "#c084fc", // Lavanda suave
    "#38bdf8", // Azul celeste
    "#34d399", // Esmeralda
    "#64748b", // Ardósia (Outros)
  ];

  const sortedCategories = [...(data.categoryBreakdown || [])]
    .filter((c) => c.totalAmount > 0)
    .sort((a, b) => b.totalAmount - a.totalAmount);

  // Mantém Top 5 limpo e agrupa categorias menores em "Outros" para o donut não ficar fragmentado
  const topCategories = sortedCategories.slice(0, 5);
  const otherCategories = sortedCategories.slice(5);
  const totalPieValue = sortedCategories.reduce((acc, item) => acc + item.totalAmount, 0);

  const groupedCategories =
    otherCategories.length > 0
      ? [
          ...topCategories,
          {
            id: "others",
            name: `Outros (${otherCategories.length})`,
            color: HARMONIC_PALETTE[5],
            totalAmount: otherCategories.reduce((sum, c) => sum + c.totalAmount, 0),
            percentage:
              totalPieValue > 0
                ? (otherCategories.reduce((sum, c) => sum + c.totalAmount, 0) / totalPieValue) * 100
                : 0,
          },
        ]
      : topCategories;

  const pieData = groupedCategories.map((category, index) => ({
    ...category,
    color: HARMONIC_PALETTE[index % HARMONIC_PALETTE.length],
    value: category.totalAmount,
  }));

  const activePieEntry = activePieIndex !== null ? pieData[activePieIndex] : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
      {/* Gráfico Principal: Evolução Financeira */}
      <div
        className="lg:col-span-2 glass animate-in overflow-hidden flex flex-col rounded-3xl"
        style={{ animationDelay: "300ms" }}
      >
        <div className="px-6 py-4 border-b border-[#d4af37]/25 bg-purple-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-[#b8860b] via-[#d4af37] to-[#9a6f07] rounded-2xl text-[#0b0518] shadow-lg shadow-[#d4af37]/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-wider">
                Evolução Financeira
              </h3>
              <div className="flex items-center gap-3 mt-0.5 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Receitas
                </span>
                <span className="inline-flex items-center gap-1.5 text-rose-400">
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  Despesas
                </span>
              </div>
            </div>
          </div>

          {/* Seletor de Período em Lista Suspensa direto no Gráfico */}
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <Select value={period} onValueChange={(v) => onPeriodChange(v as ChartPeriod)}>
              <SelectTrigger
                className="h-9 min-w-[155px] rounded-xl text-xs font-bold tracking-wide border-[#d4af37]/40 bg-[#120724]/90 text-[#f3d87d] hover:border-[#d4af37] focus:ring-[#d4af37]/40"
                data-testid="chart-period-select"
              >
                <div className="flex items-center gap-2">
                  <CalendarRange className="w-3.5 h-3.5 text-[#d4af37] shrink-0" />
                  <SelectValue placeholder="Período" />
                </div>
              </SelectTrigger>
              <SelectContent className="rounded-xl border border-[#d4af37]/35 bg-[#16092b]/95 backdrop-blur-2xl text-purple-50 shadow-2xl">
                {(Object.keys(PERIOD_LABELS) as ChartPeriod[]).map((key) => (
                  <SelectItem
                    key={key}
                    value={key}
                    className="text-xs font-semibold focus:bg-[#d4af37]/20 focus:text-[#f3d87d] cursor-pointer"
                  >
                    {PERIOD_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className={`p-5 sm:p-6 flex-1 transition-opacity duration-200 ${isUpdating ? "opacity-70" : "opacity-100"}`}>
          {monthlyTrendData.length > 0 ? (
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={monthlyTrendData}
                  margin={{ top: 12, right: 12, left: -4, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorReceitas" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="colorGastos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#fb7185" stopOpacity={0.36} />
                      <stop offset="95%" stopColor="#fb7185" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    vertical={false}
                    stroke="rgba(216, 180, 254, 0.14)"
                  />
                  <XAxis
                    dataKey="month"
                    stroke="#b4a6cc"
                    fontSize={11}
                    fontWeight={600}
                    tickLine={false}
                    axisLine={false}
                    dy={10}
                  />
                  <YAxis
                    stroke="#b4a6cc"
                    tickFormatter={formatCompactCurrency}
                    fontSize={11}
                    fontWeight={600}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                  />
                  <Tooltip
                    cursor={{ stroke: "#d4af37", strokeWidth: 1.5, strokeDasharray: "4 4" }}
                    content={<CustomAreaTooltip />}
                  />
                  <Area
                    type="monotone"
                    dataKey="receitas"
                    stroke="#34d399"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#colorReceitas)"
                    name="Receitas"
                    activeDot={{ r: 6, fill: "#34d399", stroke: "#0b0518", strokeWidth: 2 }}
                    animationDuration={900}
                  />
                  <Area
                    type="monotone"
                    dataKey="despesas"
                    stroke="#fb7185"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#colorGastos)"
                    name="Despesas"
                    activeDot={{ r: 6, fill: "#fb7185", stroke: "#0b0518", strokeWidth: 2 }}
                    animationDuration={900}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-80 flex items-center justify-center text-muted-foreground text-sm">
              Sem dados financeiros para o período selecionado.
            </div>
          )}
        </div>
      </div>

      {/* Gráfico de Rosca: Gastos por Categoria */}
      <div
        className="glass animate-in overflow-hidden flex flex-col rounded-3xl"
        style={{ animationDelay: "400ms" }}
      >
        <div className="px-6 py-4 border-b border-[#d4af37]/25 bg-purple-500/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-[#b8860b] via-[#d4af37] to-[#9a6f07] rounded-2xl text-[#0b0518] shadow-lg shadow-[#d4af37]/20">
              <PieChartIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-wider">Categorias</h3>
              <p className="text-[11px] text-purple-200/70 font-medium">Distribuição dos gastos</p>
            </div>
          </div>
        </div>

        <div className={`p-5 flex-1 flex flex-col justify-between transition-opacity duration-200 ${isUpdating ? "opacity-70" : "opacity-100"}`}>
          {pieData.length > 0 ? (
            <>
              <div className="h-52 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={86}
                      paddingAngle={2.5}
                      cornerRadius={6}
                      dataKey="value"
                      onClick={() => setLocation("/relatorios")}
                      onMouseEnter={(_, index) => setActivePieIndex(index)}
                      onMouseLeave={() => setActivePieIndex(null)}
                      style={{ cursor: "pointer" }}
                      animationDuration={450}
                    >
                      {pieData.map((entry, index) => (
                        <Cell
                          key={`cell-${entry.id || index}`}
                          fill={entry.color}
                          stroke="rgba(11, 5, 24, 0.85)"
                          strokeWidth={2}
                          className="transition-all duration-200"
                          style={{
                            filter:
                              activePieIndex === index
                                ? "brightness(1.18) drop-shadow(0 0 10px rgba(212,175,55,0.4))"
                                : "none",
                            opacity: activePieIndex === null || activePieIndex === index ? 1 : 0.4,
                          }}
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<></>} />
                  </PieChart>
                </ResponsiveContainer>

                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none w-28">
                  {activePieEntry ? (
                    <div>
                      <p className="text-[10px] font-bold text-[#f3d87d] uppercase tracking-wider truncate mb-0.5">
                        {activePieEntry.name}
                      </p>
                      <p className="text-base font-extrabold text-white tabular-nums leading-tight">
                        {formatCurrency(activePieEntry.value)}
                      </p>
                      <p className="text-[11px] font-bold text-purple-200/80 mt-0.5 tabular-nums">
                        {activePieEntry.percentage.toFixed(1)}%
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-[10px] font-bold text-purple-200/70 uppercase tracking-wider mb-0.5">
                        Total Gasto
                      </p>
                      <p className="text-base font-extrabold text-white tabular-nums leading-tight">
                        {formatCurrency(totalPieValue)}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Lista precisa com barra proporcional, valor e percentual */}
              <div className="mt-3 space-y-2">
                {pieData.map((item, i) => {
                  const isActive = activePieIndex === i;
                  return (
                    <div
                      key={item.id || i}
                      onMouseEnter={() => setActivePieIndex(i)}
                      onMouseLeave={() => setActivePieIndex(null)}
                      onClick={() => setLocation("/relatorios")}
                      className={`px-2.5 py-1.5 rounded-xl cursor-pointer transition-all ${
                        isActive
                          ? "bg-purple-500/20 border border-[#d4af37]/35"
                          : "hover:bg-purple-500/10 border border-transparent"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="text-xs font-semibold text-purple-100 truncate">
                            {item.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="text-xs font-bold text-white">
                            {formatCurrency(item.value)}
                          </span>
                          <span className="text-[10px] font-bold text-[#f3d87d] w-10 text-right">
                            {item.percentage.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                      <div className="h-1 w-full rounded-full bg-[#0e051d] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(2, item.percentage))}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="h-64 flex items-center justify-center text-muted-foreground">
              <p className="text-sm font-medium">Nenhum gasto registrado</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
