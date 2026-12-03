import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ExpandButton } from "@/components/ui/expand-button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn, formatCurrency } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useState } from "react";
import { useUserId } from "@/contexts/AuthContext";
import { Plus, Target, TrendingUp, DollarSign, Edit, Trash2, Calendar, BarChart3 } from "lucide-react";
import SavedReportsPanel from "@/components/reports/SavedReportsPanel";
import type { Goal } from "@shared/schema";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line
} from "recharts";

export default function RelatoriosPage() {
  const [selectedPeriod, setSelectedPeriod] = useState("mes-atual");
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [goalToDelete, setGoalToDelete] = useState<string | null>(null);
  const [goalForm, setGoalForm] = useState({
    name: "",
    description: "",
    type: "",
    targetAmount: "",
    period: "monthly",
    targetDate: "",
    categoryId: "",
    color: "#3B82F6",
    icon: "fas fa-bullseye"
  });
  const userId = useUserId();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: dashboardData } = useQuery<any>({
    queryKey: ["/api/dashboard"],
  });

  const { data: bills = [] } = useQuery<any[]>({
    queryKey: ["/api/bills"],
  });

  const { data: categories = [] } = useQuery<any[]>({
    queryKey: ["/api/categories"],
  });

  const { data: goals = [] } = useQuery<Goal[]>({
    queryKey: ["/api/goals"],
  });

  const createGoalMutation = useMutation({
    mutationFn: async (goalData: any) => {
      return apiRequest("POST", `/api/goals/${userId}`, goalData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/goals", userId] });
      setIsGoalModalOpen(false);
      resetGoalForm();
      toast({
        title: "Meta criada",
        description: "Sua meta financeira foi criada com sucesso!",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao criar meta financeira.",
        variant: "destructive",
      });
    },
  });

  const updateGoalMutation = useMutation({
    mutationFn: async ({ goalId, data }: { goalId: string; data: any }) => {
      return apiRequest("PATCH", `/api/goals/${goalId}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/goals"] });
      setIsGoalModalOpen(false);
      setSelectedGoal(null);
      resetGoalForm();
      toast({
        title: "Meta atualizada",
        description: "Sua meta financeira foi atualizada com sucesso!",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao atualizar meta financeira.",
        variant: "destructive",
      });
    },
  });

  const deleteGoalMutation = useMutation({
    mutationFn: async (goalId: string) => {
      return apiRequest("DELETE", `/api/goals/${goalId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/goals"] });
      toast({
        title: "Meta excluída",
        description: "Sua meta financeira foi removida com sucesso!",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao excluir meta financeira.",
        variant: "destructive",
      });
    },
  });

  // Preparar dados para gráficos interativos
  const categoryData = categories?.map((category: any, index: number) => {
    const categoryBills = bills.filter((bill: any) => bill.categoryId === category.id);
    const totalAmount = categoryBills.reduce((sum: number, bill: any) => sum + parseFloat(bill.amount), 0);

    // Cores vibrantes para fallback
    const CHART_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4', '#EC4899'];
    const fallbackColor = CHART_COLORS[index % CHART_COLORS.length];

    return {
      name: category.name,
      value: totalAmount,
      color: (category.color && category.color !== '#000000' && category.color !== '#000') ? category.color : fallbackColor,
      icon: category.icon,
      bills: categoryBills.length
    };
  }).filter((cat: any) => cat.value > 0) || [];

  // Dados mensais simulados para gráfico de tendência
  // Dados reais da API
  const monthlyData = dashboardData?.monthlyHistory || [];

  // Cores vibrantes para os gráficos
  const CHART_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4', '#EC4899'];

  const handleCategoryClick = (data: any) => {
    console.log("Clicou na categoria:", data);
    // Aqui poderia navegar para detalhes da categoria ou mostrar modal
  };

  const handleBarClick = (data: any, index: number) => {
    console.log("Clicou no período:", data);
    // Aqui poderia mostrar detalhes do mês específico
  };

  const resetGoalForm = () => {
    setGoalForm({
      name: "",
      description: "",
      type: "",
      targetAmount: "",
      period: "monthly",
      targetDate: "",
      categoryId: "",
      color: "#3B82F6",
      icon: "fas fa-bullseye"
    });
  };

  const handleCreateGoal = () => {
    setSelectedGoal(null);
    resetGoalForm();
    setIsGoalModalOpen(true);
  };

  const handleEditGoal = (goal: Goal) => {
    setSelectedGoal(goal);
    setGoalForm({
      name: goal.name,
      description: goal.description || "",
      type: goal.type,
      targetAmount: String(goal.targetAmount),
      period: goal.period,
      targetDate: goal.targetDate ? String(goal.targetDate) : "",
      categoryId: goal.categoryId ? String(goal.categoryId) : "none",
      color: goal.color || "#3B82F6",
      icon: goal.icon || "fas fa-bullseye"
    });
    setIsGoalModalOpen(true);
  };

  const handleGoalSubmit = () => {
    if (!goalForm.name || !goalForm.type || !goalForm.targetAmount) {
      toast({
        title: "Erro",
        description: "Por favor, preencha todos os campos obrigatórios.",
        variant: "destructive",
      });
      return;
    }

    const goalData = {
      ...goalForm,
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      categoryId: goalForm.categoryId && goalForm.categoryId !== "none" ? parseInt(goalForm.categoryId) : null,
      targetAmount: parseFloat(goalForm.targetAmount),
      targetDate: goalForm.targetDate || null,
    };

    if (selectedGoal) {
      updateGoalMutation.mutate({ goalId: String(selectedGoal.id), data: goalData });
    } else {
      createGoalMutation.mutate(goalData);
    }
  };

  const handleDeleteGoal = (goalId: number) => {
    setGoalToDelete(String(goalId));
    setIsDeleteModalOpen(true);
  };

  const confirmDeleteGoal = () => {
    if (goalToDelete) {
      deleteGoalMutation.mutate(goalToDelete);
      setIsDeleteModalOpen(false);
      setGoalToDelete(null);
    }
  };

  const cancelDeleteGoal = () => {
    setIsDeleteModalOpen(false);
    setGoalToDelete(null);
  };

  const getGoalProgress = (goal: Goal) => {
    const current = parseFloat(goal.currentAmount || "0");
    const target = parseFloat(goal.targetAmount);
    return target > 0 ? (current / target) * 100 : 0;
  };

  const getGoalIcon = (type: string) => {
    switch (type) {
      case "savings":
        return <Target className="w-5 h-5" />;
      case "expense_limit":
        return <TrendingUp className="w-5 h-5" />;
      case "income_target":
        return <DollarSign className="w-5 h-5" />;
      default:
        return <Target className="w-5 h-5" />;
    }
  };

  const getGoalTypeLabel = (type: string) => {
    switch (type) {
      case "savings":
        return "Economia";
      case "expense_limit":
        return "Limite de Gasto";
      case "income_target":
        return "Meta de Receita";
      default:
        return "Outro";
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6 pt-10 lg:pt-0">
          <div className="space-y-1">
            <h1 className="text-3xl font-black text-foreground tracking-tight">Relatórios Financeiros</h1>
            <p className="text-sm text-muted-foreground font-medium">
              Análise detalhada das suas finanças com gráficos interativos
            </p>
          </div>

          <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
            <SelectTrigger className="h-10 w-full sm:w-48 glass rounded-full border-white/40 font-black text-[11px] uppercase tracking-wider justify-between focus:ring-primary/20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                <SelectItem value="mes-atual" className="font-bold text-xs uppercase">Mês Atual</SelectItem>
                <SelectItem value="trimestre" className="font-bold text-xs uppercase">Últimos 3 meses</SelectItem>
                <SelectItem value="semestre" className="font-bold text-xs uppercase">Últimos 6 meses</SelectItem>
                <SelectItem value="ano" className="font-bold text-xs uppercase">Último ano</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Tabs defaultValue="visao-geral" className="w-full">
          <TabsList className="grid w-full grid-cols-2 md:grid-cols-5 bg-[#1b0b33]/60 backdrop-blur-xl p-1 rounded-2xl border border-purple-300/20 h-auto gap-1 mb-8">
            <TabsTrigger value="visao-geral" className="rounded-xl font-bold text-[10px] uppercase tracking-widest py-3 text-purple-200/80 data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#b8860b] data-[state=active]:via-[#d4af37] data-[state=active]:to-[#c49622] data-[state=active]:text-[#0b0518] shadow-sm transition-all">Visão Geral</TabsTrigger>
            <TabsTrigger value="categorias" className="rounded-xl font-bold text-[10px] uppercase tracking-widest py-3 text-purple-200/80 data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#b8860b] data-[state=active]:via-[#d4af37] data-[state=active]:to-[#c49622] data-[state=active]:text-[#0b0518] shadow-sm transition-all">Por Categoria</TabsTrigger>
            <TabsTrigger value="tendencias" className="rounded-xl font-bold text-[10px] uppercase tracking-widest py-3 text-purple-200/80 data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#b8860b] data-[state=active]:via-[#d4af37] data-[state=active]:to-[#c49622] data-[state=active]:text-[#0b0518] shadow-sm transition-all">Tendências</TabsTrigger>
            <TabsTrigger value="metas" className="rounded-xl font-bold text-[10px] uppercase tracking-widest py-3 text-purple-200/80 data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#b8860b] data-[state=active]:via-[#d4af37] data-[state=active]:to-[#c49622] data-[state=active]:text-[#0b0518] shadow-sm transition-all">Metas</TabsTrigger>
            <TabsTrigger value="arquivos" className="rounded-xl font-bold text-[10px] uppercase tracking-widest py-3 text-purple-200/80 data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#b8860b] data-[state=active]:via-[#d4af37] data-[state=active]:to-[#c49622] data-[state=active]:text-[#0b0518] shadow-sm transition-all">Arquivos</TabsTrigger>
          </TabsList>

          <TabsContent value="visao-geral" className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <Card className="rounded-3xl border-none glass shadow-md overflow-hidden relative group hover:shadow-xl transition-all duration-300">
                <div className="absolute top-0 left-0 w-1.5 h-full bg-blue-500"></div>
                <CardHeader className="pb-3 px-6 pt-6">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-70">Receita Total</p>
                  <div className="text-2xl font-black text-blue-600 tracking-tight mt-1">
                    {formatCurrency(dashboardData?.monthlyIncome || 0)}
                  </div>
                </CardHeader>
              </Card>

              <Card className="rounded-3xl border-none glass shadow-md overflow-hidden relative group hover:shadow-xl transition-all duration-300">
                <div className="absolute top-0 left-0 w-1.5 h-full bg-red-500"></div>
                <CardHeader className="pb-3 px-6 pt-6">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-70">Despesas Totais</p>
                  <div className="text-2xl font-black text-red-600 tracking-tight mt-1">
                    {formatCurrency(dashboardData?.monthlyExpenses || 0)}
                  </div>
                </CardHeader>
              </Card>

              <Card className="rounded-3xl border-none glass shadow-md overflow-hidden relative group hover:shadow-xl transition-all duration-300">
                <div className="absolute top-0 left-0 w-1.5 h-full bg-green-500"></div>
                <CardHeader className="pb-3 px-6 pt-6">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-70">Saldo Final</p>
                  <div className="text-2xl font-black text-green-600 tracking-tight mt-1">
                    {formatCurrency(dashboardData?.monthlyBalance || 0)}
                  </div>
                </CardHeader>
              </Card>

              <Card className="rounded-3xl border-none glass shadow-md overflow-hidden relative group hover:shadow-xl transition-all duration-300">
                <div className="absolute top-0 left-0 w-1.5 h-full bg-orange-500"></div>
                <CardHeader className="pb-3 px-6 pt-6">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-70">Taxa de Economia</p>
                  <div className="text-2xl font-black text-orange-600 tracking-tight mt-1">
                    {dashboardData?.monthlyIncome && dashboardData?.monthlyBalance
                      ? ((dashboardData.monthlyBalance / dashboardData.monthlyIncome) * 100).toFixed(1)
                      : "0"}%
                  </div>
                </CardHeader>
              </Card>
            </div>

            {/* Gráfico de Receitas vs Despesas */}
            <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden">
              <div className="bg-gradient-to-r from-emerald-50 to-green-50 dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-emerald-500/10 rounded-2xl text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-inner">
                    <TrendingUp className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-[#0a2342] dark:text-white uppercase tracking-tight">Evolução Mensal</h3>
                    <p className="text-[10px] text-muted-foreground font-black uppercase tracking-widest opacity-70">Equilíbrio entre ganhos e gastos no tempo</p>
                  </div>
                </div>
              </div>
              <div className="p-6">
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={monthlyData} onClick={handleBarClick}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip
                      formatter={(value: number) => [formatCurrency(value), ""]}
                      labelStyle={{ color: '#374151' }}
                      contentStyle={{
                        backgroundColor: '#f9fafb',
                        border: '1px solid #e5e7eb',
                        borderRadius: '6px'
                      }}
                    />
                    <Bar dataKey="receitas" fill="#10B981" name="Receitas" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="despesas" fill="#EF4444" name="Despesas" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="categorias" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Gráfico de Pizza Interativo */}
              <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
                <div className="bg-gradient-to-r from-purple-50 to-violet-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-purple-100 dark:bg-purple-900/20 rounded-lg">
                      <BarChart3 className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Distribuição por Categoria</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Clique nas fatias para ver detalhes</p>
                    </div>
                  </div>
                </div>
                <div className="p-6">
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie
                        data={categoryData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={120}
                        paddingAngle={5}
                        dataKey="value"
                        onClick={handleCategoryClick}
                        style={{ cursor: 'pointer' }}
                      >
                        {categoryData.map((entry: any, index: number) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.color}
                            stroke="#fff"
                            strokeWidth={2}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => [formatCurrency(value), "Valor"]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Lista de Categorias */}
              <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
                <div className="bg-gradient-to-r from-amber-50 to-orange-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-amber-100 dark:bg-amber-900/20 rounded-lg">
                      <BarChart3 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Ranking de Categorias</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Maiores gastos por categoria</p>
                    </div>
                  </div>
                </div>
                <div className="p-6">
                  <div className="space-y-4">
                    {categoryData
                      .sort((a: any, b: any) => b.value - a.value)
                      .map((category: any, index: number) => (
                        <div key={category.name} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                          <div className="flex items-center space-x-3">
                            <div
                              className="w-10 h-10 rounded-lg flex items-center justify-center"
                              style={{ backgroundColor: category.color }}
                            >
                              <i className={`${category.icon} text-white text-sm`}></i>
                            </div>
                            <div>
                              <div className="font-medium">{category.name}</div>
                              <div className="text-sm text-muted-foreground">
                                {category.bills} conta{category.bills > 1 ? 's' : ''}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold">{formatCurrency(category.value)}</div>
                            <Badge variant="secondary">
                              #{index + 1}
                            </Badge>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="tendencias" className="space-y-6">
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-emerald-50 to-green-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-100 dark:bg-emerald-900/20 rounded-lg">
                      <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Tendência de Economia</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Evolução do seu saldo mensal ao longo do tempo</p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="p-6">
                <ResponsiveContainer width="100%" height={400}>
                  <AreaChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip
                      formatter={(value: number) => [formatCurrency(value), ""]}
                    />
                    <Area
                      type="monotone"
                      dataKey="economia"
                      stroke="#10B981"
                      fill="#10B981"
                      fillOpacity={0.3}
                      strokeWidth={3}
                      name="Economia"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-blue-100 dark:bg-blue-900/20 rounded-lg">
                      <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Receitas e Despesas</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Comparação detalhada mês a mês</p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="p-6">
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip
                      formatter={(value: number) => [formatCurrency(value), ""]}
                    />
                    <Line
                      type="monotone"
                      dataKey="receitas"
                      stroke="#10B981"
                      strokeWidth={3}
                      dot={{ fill: '#10B981', strokeWidth: 2, r: 4 }}
                      name="Receitas"
                    />
                    <Line
                      type="monotone"
                      dataKey="despesas"
                      stroke="#EF4444"
                      strokeWidth={3}
                      dot={{ fill: '#EF4444', strokeWidth: 2, r: 4 }}
                      name="Despesas"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="metas" className="space-y-6">
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-purple-50 to-violet-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-purple-100 dark:bg-purple-900/20 rounded-lg">
                      <Target className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Metas Financeiras</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Crie e acompanhe suas metas de economia, gastos e receitas</p>
                    </div>
                  </div>
                  <ExpandButton
                    variant="gold"
                    onClick={handleCreateGoal}
                    icon={<Plus size={16} strokeWidth={2.75} />}
                    label="Nova Meta"
                    data-testid="button-create-goal"
                  />
                </div>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {goals.map((goal: Goal) => {
                    const progress = getGoalProgress(goal);
                    const category = categories.find((c: any) => c.id === goal.categoryId);

                    return (
                      <div key={goal.id} className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden hover:shadow-xl transition-all duration-300" data-testid={`goal-card-${goal.id}`}>
                        <div
                          className="absolute top-0 left-0 right-0 h-1 transition-all duration-300"
                          style={{
                            background: `linear-gradient(90deg, ${goal.color} ${progress}%, #e5e7eb ${progress}%)`
                          }}
                        />

                        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-3">
                              <div
                                className="w-10 h-10 rounded-lg flex items-center justify-center text-white"
                                style={{ backgroundColor: goal.color || "#3B82F6" }}
                              >
                                {getGoalIcon(goal.type)}
                              </div>
                              <div>
                                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{goal.name}</h3>
                                <p className="text-sm text-gray-600 dark:text-gray-400">{getGoalTypeLabel(goal.type)}</p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleEditGoal(goal)}
                                data-testid={`button-edit-goal-${goal.id}`}
                              >
                                <Edit size={14} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteGoal(goal.id)}
                                data-testid={`button-delete-goal-${goal.id}`}
                                className="text-red-500 hover:text-red-700"
                              >
                                <Trash2 size={14} />
                              </Button>
                            </div>
                          </div>
                        </div>

                        <div className="p-6">
                          <div className="space-y-4">
                            {goal.description && (
                              <p className="text-sm text-muted-foreground">{goal.description}</p>
                            )}

                            {category && (
                              <div className="flex items-center gap-2">
                                <div
                                  className="w-4 h-4 rounded-full"
                                  style={{ backgroundColor: category.color }}
                                />
                                <span className="text-sm text-muted-foreground">{category.name}</span>
                              </div>
                            )}

                            <div className="space-y-2">
                              <div className="flex items-center justify-between text-sm">
                                <span className="font-medium">Progresso</span>
                                <span className="text-muted-foreground">{progress.toFixed(1)}%</span>
                              </div>

                              <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                                <div
                                  className="h-2 rounded-full transition-all duration-500 ease-out"
                                  style={{
                                    width: `${Math.min(progress, 100)}%`,
                                    backgroundColor: progress > 100 ? '#EF4444' : (goal.color || "#3B82F6")
                                  }}
                                />
                              </div>

                              <div className="flex items-center justify-between text-sm text-muted-foreground">
                                <span>R$ {parseFloat(goal.currentAmount || "0").toFixed(2)}</span>
                                <span>R$ {parseFloat(goal.targetAmount).toFixed(2)}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-4 pt-2 border-t border-gray-100 dark:border-gray-800">
                              <div className="flex items-center gap-1 text-sm text-muted-foreground">
                                <Calendar size={12} />
                                <span className="capitalize">{goal.period === 'monthly' ? 'Mensal' : goal.period === 'yearly' ? 'Anual' : 'Personalizado'}</span>
                              </div>

                              <Badge
                                variant={goal.isActive ? "default" : "secondary"}
                                className="text-xs"
                              >
                                {goal.isActive ? "Ativa" : "Inativa"}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {goals.length === 0 && (
                    <div className="md:col-span-2 lg:col-span-3 bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
                      <div className="flex flex-col items-center justify-center py-12 px-6">
                        <div className="w-20 h-20 bg-gradient-to-br from-blue-100 to-indigo-100 dark:from-blue-900/20 dark:to-indigo-900/20 rounded-full flex items-center justify-center mb-4">
                          <Target className="w-10 h-10 text-blue-600 dark:text-blue-400" />
                        </div>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                          Nenhuma meta criada
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400 text-center mb-4 max-w-md">
                          Crie suas primeira meta financeira para começar a acompanhar seus objetivos de economia, gastos ou receitas.
                        </p>
                        <Button onClick={handleCreateGoal} className="flex items-center gap-2">
                          <Plus size={16} />
                          Criar Primeira Meta
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="arquivos" className="space-y-6">
            <SavedReportsPanel />
          </TabsContent>
        </Tabs>

        {/* Modal de Criação/Edição de Meta */}
        <Dialog open={isGoalModalOpen} onOpenChange={setIsGoalModalOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Target className="text-blue-600" size={20} />
                {selectedGoal ? "Editar Meta" : "Nova Meta Financeira"}
              </DialogTitle>
              <DialogDescription>
                {selectedGoal
                  ? "Modifique as informações da sua meta financeira"
                  : "Defina uma nova meta para acompanhar seus objetivos financeiros"
                }
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <Label htmlFor="goal-name">Nome da Meta *</Label>
                  <Input
                    id="goal-name"
                    type="text"
                    value={goalForm.name}
                    onChange={(e) => setGoalForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Ex: Economia para viagem"
                    data-testid="input-goal-name"
                  />
                </div>

                <div className="md:col-span-2">
                  <Label htmlFor="goal-description">Descrição</Label>
                  <Textarea
                    id="goal-description"
                    value={goalForm.description}
                    onChange={(e) => setGoalForm(prev => ({ ...prev, description: e.target.value }))}
                    placeholder="Descrição opcional da meta"
                    data-testid="input-goal-description"
                  />
                </div>

                <div>
                  <Label htmlFor="goal-type">Tipo de Meta *</Label>
                  <Select
                    value={goalForm.type}
                    onValueChange={(value) => setGoalForm(prev => ({ ...prev, type: value }))}
                  >
                    <SelectTrigger data-testid="select-goal-type">
                      <SelectValue placeholder="Selecione o tipo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="savings">Economia</SelectItem>
                      <SelectItem value="expense_limit">Limite de Gasto</SelectItem>
                      <SelectItem value="income_target">Meta de Receita</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="goal-amount">Valor Alvo *</Label>
                  <Input
                    id="goal-amount"
                    type="number"
                    value={goalForm.targetAmount}
                    onChange={(e) => setGoalForm(prev => ({ ...prev, targetAmount: e.target.value }))}
                    placeholder="0.00"
                    step="0.01"
                    min="0"
                    data-testid="input-goal-amount"
                  />
                </div>

                <div>
                  <Label htmlFor="goal-period">Período</Label>
                  <Select
                    value={goalForm.period}
                    onValueChange={(value) => setGoalForm(prev => ({ ...prev, period: value }))}
                  >
                    <SelectTrigger data-testid="select-goal-period">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Mensal</SelectItem>
                      <SelectItem value="yearly">Anual</SelectItem>
                      <SelectItem value="custom">Personalizado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="goal-category">Categoria</Label>
                  <Select
                    value={goalForm.categoryId}
                    onValueChange={(value) => setGoalForm(prev => ({ ...prev, categoryId: value }))}
                  >
                    <SelectTrigger data-testid="select-goal-category">
                      <SelectValue placeholder="Selecione uma categoria" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhuma categoria</SelectItem>
                      {categories.map((category: any) => (
                        <SelectItem key={category.id} value={category.id}>
                          <div className="flex items-center gap-2">
                            <div
                              className="w-3 h-3 rounded-full"
                              style={{ backgroundColor: category.color }}
                            />
                            {category.name}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {goalForm.period === "custom" && (
                  <div>
                    <Label htmlFor="goal-target-date">Data Alvo</Label>
                    <Input
                      id="goal-target-date"
                      type="date"
                      value={goalForm.targetDate}
                      onChange={(e) => setGoalForm(prev => ({ ...prev, targetDate: e.target.value }))}
                      data-testid="input-goal-target-date"
                    />
                  </div>
                )}

                <div>
                  <Label htmlFor="goal-color">Cor</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="goal-color"
                      type="color"
                      value={goalForm.color}
                      onChange={(e) => setGoalForm(prev => ({ ...prev, color: e.target.value }))}
                      className="w-12 h-10 p-1 rounded"
                      data-testid="input-goal-color"
                    />
                    <Input
                      type="text"
                      value={goalForm.color}
                      onChange={(e) => setGoalForm(prev => ({ ...prev, color: e.target.value }))}
                      placeholder="#3B82F6"
                      className="flex-1"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="goal-icon">Ícone</Label>
                  <Input
                    id="goal-icon"
                    type="text"
                    value={goalForm.icon}
                    onChange={(e) => setGoalForm(prev => ({ ...prev, icon: e.target.value }))}
                    placeholder="fas fa-bullseye"
                    data-testid="input-goal-icon"
                  />
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-white"
                    style={{ backgroundColor: goalForm.color }}
                  >
                    <i className={`${goalForm.icon} text-sm`}></i>
                  </div>
                  <div>
                    <p className="font-medium">
                      {goalForm.name || "Nome da Meta"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {goalForm.type ? getGoalTypeLabel(goalForm.type) : "Tipo de Meta"}
                    </p>
                  </div>
                  <div className="ml-auto text-right">
                    <p className="font-bold text-lg">
                      R$ {goalForm.targetAmount || "0,00"}
                    </p>
                    <p className="text-sm text-muted-foreground capitalize">
                      {goalForm.period === 'monthly' ? 'Mensal' : goalForm.period === 'yearly' ? 'Anual' : 'Personalizado'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setIsGoalModalOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleGoalSubmit}
                disabled={createGoalMutation.isPending || updateGoalMutation.isPending}
                className="flex items-center gap-2"
                data-testid="button-save-goal"
              >
                {(createGoalMutation.isPending || updateGoalMutation.isPending) ? "Salvando..." : (
                  <>
                    <Target size={16} />
                    {selectedGoal ? "Atualizar Meta" : "Criar Meta"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Modal de Confirmação de Exclusão */}
        <AlertDialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
              <AlertDialogDescription>
                Tem certeza que deseja excluir esta meta? Esta operação não poderá ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={cancelDeleteGoal}>
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={confirmDeleteGoal}
                className="bg-red-600 hover:bg-red-700 text-white"
                data-testid="button-confirm-delete-goal"
              >
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
  );
}