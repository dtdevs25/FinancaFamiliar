import { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, AreaChart, Area, LineChart, Line } from 'recharts';
import { useLocation } from 'wouter';
import { useToast } from '@/hooks/use-toast';
import { TrendingUp, DollarSign } from "lucide-react";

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



  // Mock data for monthly trend with more vibrant data
  // Use real data from API
  const monthlyTrendData = data.monthlyHistory || [];

  // Preparar dados do gráfico de pizza com cores vibrantes
  const CHART_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4', '#EC4899'];
  const pieData = data.categoryBreakdown.map((category, index) => ({
    ...category,
    // Use fallback color if category color is falsy OR black (#000000)
    // Use category ID for stable color selection, matching Relatorios behavior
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

  // Função para lidar com cliques nos gráficos
  const handleChartClick = (data: any, chartType: string) => {
    toast({
      title: "Navegando para detalhes",
      description: `Visualizando dados de ${chartType}`,
    });

    if (chartType === 'categoria') {
      setLocation('/relatorios');
    } else if (chartType === 'mensal') {
      setLocation('/calendario');
    }
  };

  const handlePieClick = (data: any, index: number) => {
    toast({
      title: `Categoria: ${data.name}`,
      description: `${formatCurrency(data.value)} (${data.percentage.toFixed(1)}%)`,
    });
    setLocation('/contas');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
      {/* Enhanced Monthly Trend Chart */}
      <div className="lg:col-span-2 bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/20 rounded-lg">
                <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Evolução Mensal</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">Clique nas barras para ver detalhes no calendário</p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-6">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyTrendData}
                onClick={(data: any) => handleChartClick(data, 'mensal')}
                style={{ cursor: 'pointer' }}
              >
                <defs>
                  <linearGradient id="colorReceitas" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.1} />
                  </linearGradient>
                  <linearGradient id="colorGastos" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#EF4444" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="#EF4444" stopOpacity={0.1} />
                  </linearGradient>
                  <linearGradient id="colorEconomia" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.1} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.5} />
                <XAxis
                  dataKey="month"
                  stroke="#64748b"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#64748b"
                  tickFormatter={formatCurrency}
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  formatter={(value: number, name: string) => [formatCurrency(value), name]}
                  labelStyle={{ color: '#1f2937', fontWeight: 'bold' }}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    border: '2px solid #e5e7eb',
                    borderRadius: '12px',
                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="receitas"
                  stroke="#10B981"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorReceitas)"
                  name="Receitas"
                />
                <Area
                  type="monotone"
                  dataKey="despesas"
                  stroke="#EF4444"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorGastos)"
                  name="Despesas"
                />
                <Area
                  type="monotone"
                  dataKey="economia"
                  stroke="#3B82F6"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorEconomia)"
                  name="Economia"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Interactive Pie Chart */}
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="bg-gradient-to-r from-purple-50 to-violet-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-purple-100 dark:bg-purple-900/20 rounded-lg">
                <DollarSign className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Distribuição por Categoria</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">Clique nas fatias para detalhes</p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-6">
          {pieData.length > 0 ? (
            <div className="h-80 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={65}
                    outerRadius={95}
                    paddingAngle={5}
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
                        stroke="#ffffff"
                        strokeWidth={activePieIndex === index ? 3 : 2}
                        className="outline-none transition-all duration-300"
                        style={{
                          filter: activePieIndex === index ? 'drop-shadow(0 0 8px rgba(0,0,0,0.2))' : 'none',
                          transform: activePieIndex === index ? 'scale(1.05)' : 'scale(1)',
                          transformOrigin: 'center'
                        }}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<></>} />
                </PieChart>
              </ResponsiveContainer>

              {/* Center Info Panel */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none select-none">
                {activePieEntry ? (
                  <div className="animate-in fade-in zoom-in-95 duration-200">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter leading-tight">
                      {activePieEntry.name}
                    </p>
                    <p className="text-xl font-black text-gray-900 dark:text-white leading-none my-0.5">
                      {formatCurrency(activePieEntry.value)}
                    </p>
                    <div className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-[10px] font-bold text-gray-600 dark:text-gray-400 mt-1">
                      {activePieEntry.percentage.toFixed(1)}%
                    </div>
                  </div>
                ) : (
                  <div className="animate-in fade-in duration-300">
                    <p className="text-[10px] font-extrabold text-gray-400 uppercase tracking-widest leading-tight">
                      Total Cap.
                    </p>
                    <p className="text-xl font-black text-blue-600 dark:text-blue-400 leading-none my-0.5">
                      {formatCurrency(totalPieValue)}
                    </p>
                    <p className="text-[9px] font-medium text-gray-400 mt-1 italic">
                      Passe o mouse
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-gray-500 dark:text-gray-400">
              <div className="text-center">
                <i className="fas fa-chart-pie text-4xl mb-4 opacity-50"></i>
                <p className="text-sm">Nenhuma categoria encontrada</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
