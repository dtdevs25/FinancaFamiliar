import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useUserId, useAuth } from "@/contexts/AuthContext";
import type { Bill, Income, Category, Notification } from "@shared/schema";
import FinancialSummaryCards from "@/components/dashboard/FinancialSummaryCards";
import ChartsSection from "@/components/dashboard/ChartsSection";
import { apiRequest } from "@/lib/queryClient";
import BillsTable from "@/components/dashboard/BillsTable";
import IncomePanel from "@/components/dashboard/IncomePanel";
import CalendarView from "@/components/dashboard/CalendarView";
import NotificationsPanel from "@/components/dashboard/NotificationsPanel";
import AIAssistant from "@/components/dashboard/AIAssistant";
import AddBillModal from "@/components/modals/AddBillModal";
import AddIncomeModal from "@/components/modals/AddIncomeModal";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Calendar, Sparkles } from "lucide-react";

// Interface para os dados do dashboard
interface DashboardData {
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyBalance: number;
  upcomingBills: number;
  bills: Bill[];
  incomes: Income[];
  categories: Category[];
  categoryBreakdown: Array<{
    id: string;
    name: string;
    color: string;
    totalAmount: number;
    percentage: number;
  }>;
  monthlyHistory: Array<{
    month: string;
    receitas: number;
    despesas: number;
    economia: number;
  }>;
}

export default function Dashboard() {
  const [isAddBillModalOpen, setIsAddBillModalOpen] = useState(false);
  const [isAddIncomeModalOpen, setIsAddIncomeModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [period, setPeriod] = useState<'monthly' | 'quarterly' | 'semester' | 'yearly'>('monthly');
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const userId = useUserId();
  const { user } = useAuth();

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Bom dia";
    if (hour < 18) return "Boa tarde";
    return "Boa noite";
  };

  const handleViewReports = () => {
    setLocation('/relatorios');
  };

  const handleSync = async () => {
    try {
      toast({ title: "Sincronizando...", description: "Iniciando processo de sincronização com o Google Agenda." });
      const res = await apiRequest("POST", "/api/calendar/sync");
      const data = await res.json();
      if (data.success) {
        toast({
          title: "Sincronização Iniciada!",
          description: "Os eventos estão sendo enviados em segundo plano. Verifique seu calendário em instantes."
        });
      } else {
        if (data.error === "Google Calendar not connected" || data.error?.includes("not connected")) {
          toast({ title: "Não conectado", description: "Conecte-se ao Google Agenda nas Configurações.", variant: "destructive" });
          setLocation('/configuracoes');
        } else {
          throw new Error(data.error || "Erro desconhecido");
        }
      }
    } catch (e) {
      toast({ title: "Erro na Sincronização", description: "Verifique se está conectado nas configurações.", variant: "destructive" });
    }
  };

  const handleExportData = async (format: 'json' | 'excel' | 'pdf' = 'excel') => {
    try {
      const response = await fetch(`/api/export?format=${format}`, {
        method: 'GET',
        credentials: 'include',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || 'Erro ao exportar dados');
      }

      // Get filename from response headers
      const contentDisposition = response.headers.get('Content-Disposition');
      const filenameMatch = contentDisposition?.match(/filename="(.+)"/);
      const filename = filenameMatch ? filenameMatch[1] : `finanfamily-export-${new Date().toISOString().split('T')[0]}`;

      if (format === 'json') {
        // Handle JSON response
        const data = await response.json();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      } else {
        // Handle binary response (Excel/PDF)
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      }

      const formatNames = { json: 'JSON', excel: 'Excel', pdf: 'PDF' };
      toast({
        title: "Dados exportados com sucesso!",
        description: `Relatório financeiro baixado em formato ${formatNames[format]}.`,
        duration: 5000,
      });
    } catch (error) {
      console.error('Erro ao exportar dados:', error);
      toast({
        title: "Erro na exportação",
        description: "Não foi possível exportar seus dados. Tente novamente.",
        variant: "destructive",
        duration: 5000,
      });
    }
  };

  const { data: dashboardData, isLoading, error } = useQuery<DashboardData>({
    queryKey: ["/api/dashboard", selectedDate.getMonth(), selectedDate.getFullYear(), period],
    queryFn: async () => {
      const response = await fetch(`/api/dashboard?month=${selectedDate.getMonth()}&year=${selectedDate.getFullYear()}&period=${period}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Network response was not ok");
      return response.json();
    },
    enabled: !!userId,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: (failureCount, error: any) => {
      if (error?.message?.includes('401') && failureCount < 3) return true;
      return false;
    },
    retryDelay: attemptIndex => Math.min(1000 * 2 ** attemptIndex, 30000),
  });

  const { data: notifications } = useQuery<Notification[]>({
    queryKey: ["/api/notifications"],
    enabled: !!userId,
  });

  // Show error message if there's an authentication or loading error
  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="text-center">
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-6">
            <h2 className="text-lg font-semibold text-destructive mb-2">
              Erro ao carregar dados
            </h2>
            <p className="text-muted-foreground mb-4">
              Houve um problema ao carregar os dados do dashboard.
              {error.message?.includes('401') ? ' Tente fazer login novamente.' : ' Tente recarregar a página.'}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90"
              data-testid="button-reload"
            >
              Recarregar Página
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="animate-pulse space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-2">
              <div className="h-8 bg-muted rounded-xl w-56"></div>
              <div className="h-4 bg-muted/70 rounded-lg w-72"></div>
            </div>
            <div className="h-10 bg-muted rounded-full w-64"></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 bg-muted/80 rounded-3xl"></div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-80 bg-muted/70 rounded-3xl"></div>
            <div className="h-80 bg-muted/70 rounded-3xl"></div>
          </div>
          <div className="h-64 bg-muted/60 rounded-3xl"></div>
        </div>
      </div>
    );
  }

  if (!dashboardData) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-foreground">Erro ao carregar dados</h2>
          <p className="text-muted-foreground mt-2">Tente recarregar a página</p>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-safe" >
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header with AI Assistant e Filtros Modernos */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6">
          <div className="space-y-1">
            <h2 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
              {getGreeting()}, {user?.firstName || "Bem-vindo"}!
            </h2>
            <p className="text-sm text-muted-foreground font-medium">Aqui está o resumo da sua saúde financeira.</p>
          </div>

          <div className="flex flex-col gap-4 w-full lg:w-auto">
            {/* Seletor de Período Estilo Tabs Moderno */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 px-1">
              {[
                { id: 'monthly', label: 'Mensal' },
                { id: 'quarterly', label: 'Trimestral' },
                { id: 'semester', label: 'Semestral' },
                { id: 'yearly', label: 'Anual' }
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPeriod(p.id as any)}
                  className={`px-5 py-2 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all whitespace-nowrap border shadow-sm ${
                    period === p.id 
                    ? 'bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#c49622] text-[#0b0518] border-transparent shadow-[#d4af37]/25' 
                    : 'bg-[#1b0b33]/55 text-purple-200/80 border-purple-300/20 hover:border-[#d4af37]/40 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3">
              {/* Navegador de Data Moderno */}
              <div className="glass p-1 rounded-full flex items-center shadow-lg border-white/40 min-w-[240px] justify-between">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 rounded-full hover:bg-primary/10 hover:text-primary transition-all ml-0.5"
                  onClick={() => {
                    const newDate = new Date(selectedDate);
                    if (period === 'yearly') newDate.setFullYear(newDate.getFullYear() - 1);
                    else if (period === 'semester') newDate.setMonth(newDate.getMonth() - 6);
                    else if (period === 'quarterly') newDate.setMonth(newDate.getMonth() - 3);
                    else newDate.setMonth(newDate.getMonth() - 1);
                    setSelectedDate(newDate);
                  }}
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>

                <div className="flex-1 flex items-center justify-center gap-2 px-4">
                  {period === 'monthly' && (
                    <Select
                      value={selectedDate.getMonth().toString()}
                      onValueChange={(val) => {
                        const newDate = new Date(selectedDate);
                        newDate.setMonth(parseInt(val));
                        setSelectedDate(newDate);
                      }}
                    >
                      <SelectTrigger className="h-9 border-0 focus:ring-0 font-black text-xs hover:text-primary transition-colors bg-transparent min-w-[100px] justify-center text-center uppercase tracking-widest">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                        {Array.from({ length: 12 }).map((_, i) => (
                          <SelectItem key={i} value={i.toString()} className="font-bold text-xs uppercase tracking-tight">
                            {format(new Date(2024, i, 1), "MMMM", { locale: ptBR }).toUpperCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  {period === 'quarterly' && (
                    <Select
                      value={Math.floor(selectedDate.getMonth() / 3).toString()}
                      onValueChange={(val) => {
                        const newDate = new Date(selectedDate);
                        newDate.setMonth(parseInt(val) * 3);
                        setSelectedDate(newDate);
                      }}
                    >
                      <SelectTrigger className="h-9 border-0 focus:ring-0 font-black text-xs hover:text-primary transition-colors bg-transparent min-w-[110px] justify-center uppercase tracking-widest">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                        <SelectItem value="0" className="font-bold text-xs uppercase">1º Trimestre</SelectItem>
                        <SelectItem value="1" className="font-bold text-xs uppercase">2º Trimestre</SelectItem>
                        <SelectItem value="2" className="font-bold text-xs uppercase">3º Trimestre</SelectItem>
                        <SelectItem value="3" className="font-bold text-xs uppercase">4º Trimestre</SelectItem>
                      </SelectContent>
                    </Select>
                  )}

                  {period === 'semester' && (
                    <Select
                      value={Math.floor(selectedDate.getMonth() / 6).toString()}
                      onValueChange={(val) => {
                        const newDate = new Date(selectedDate);
                        newDate.setMonth(parseInt(val) * 6);
                        setSelectedDate(newDate);
                      }}
                    >
                      <SelectTrigger className="h-9 border-0 focus:ring-0 font-black text-xs hover:text-primary transition-colors bg-transparent min-w-[110px] justify-center uppercase tracking-widest">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                        <SelectItem value="0" className="font-bold text-xs uppercase">1º Semestre</SelectItem>
                        <SelectItem value="1" className="font-bold text-xs uppercase">2º Semestre</SelectItem>
                      </SelectContent>
                    </Select>
                  )}

                  {period === 'yearly' && (
                    <span className="text-xs font-black uppercase tracking-widest">{selectedDate.getFullYear()}</span>
                  )}

                  {period !== 'yearly' && (
                    <>
                      <div className="w-1 h-1 rounded-full bg-border" />
                      <Select
                        value={selectedDate.getFullYear().toString()}
                        onValueChange={(val) => {
                          const newDate = new Date(selectedDate);
                          newDate.setFullYear(parseInt(val));
                          setSelectedDate(newDate);
                        }}
                      >
                        <SelectTrigger className="h-9 w-[70px] border-0 focus:ring-0 font-black text-xs bg-transparent justify-center hover:text-primary transition-colors tracking-widest">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                          {[2023, 2024, 2025, 2026].map((year) => (
                            <SelectItem key={year} value={year.toString()} className="font-bold text-xs">
                              {year}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </>
                  )}
                </div>

                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 rounded-full hover:bg-primary/10 hover:text-primary transition-all mr-0.5"
                  onClick={() => {
                    const newDate = new Date(selectedDate);
                    if (period === 'yearly') newDate.setFullYear(newDate.getFullYear() + 1);
                    else if (period === 'semester') newDate.setMonth(newDate.getMonth() + 6);
                    else if (period === 'quarterly') newDate.setMonth(newDate.getMonth() + 3);
                    else newDate.setMonth(newDate.getMonth() + 1);
                    setSelectedDate(newDate);
                  }}
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </div>

              {/* Botão de Adição Rápida / AI ou Sincronização */}
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <Button
                  onClick={handleSync}
                  className="h-11 px-6 rounded-full bg-gradient-to-r from-[#0a2342] to-[#1a3a5f] text-white font-black text-[10px] uppercase tracking-widest shadow-xl shadow-blue-900/20 hover:scale-[1.03] hover:shadow-blue-900/30 transition-all duration-300 active:scale-95 flex items-center gap-2 border border-white/10"
                >
                  <Sparkles className="w-4 h-4 text-sky-300" />
                  Sincronizar
                </Button>
                {userId && <div className="ml-0.5"><AIAssistant userId={userId} /></div>}
              </div>
            </div>
          </div>
        </div>


        {/* Financial Summary Cards */}
        {(() => {
          const monthBills = (dashboardData.bills || []).filter((bill) => {
            const isRecurring = bill.isRecurring !== false;
            if (isRecurring && bill.dueDay !== null) {
              const billDate = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), bill.dueDay);
              if (bill.recurringStartDate && new Date(bill.recurringStartDate) > billDate) return false;
              if (bill.recurringEndDate && new Date(bill.recurringEndDate) < billDate) return false;
              return true;
            }
            if (bill.dueDate) {
              const d = new Date(bill.dueDate);
              return d.getUTCMonth() === selectedDate.getMonth() && d.getUTCFullYear() === selectedDate.getFullYear();
            }
            return false;
          });
          const paidExpenses = monthBills
            .filter((b) => b.isPaid)
            .reduce((sum, b) => sum + Number(b.amount || 0), 0);
          const remainingExpenses = monthBills
            .filter((b) => !b.isPaid)
            .reduce((sum, b) => sum + Number(b.amount || 0), 0);

          return (
            <FinancialSummaryCards
              data={{
                ...dashboardData,
                paidExpenses,
                remainingExpenses,
              }}
            />
          );
        })()}

        {/* Charts Section */}
        <ChartsSection data={dashboardData} />

        {/* Bills and Income Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          <div className="lg:col-span-2">
            <BillsTable
              bills={dashboardData.bills}
              categories={dashboardData.categories}
              onAddBill={() => setIsAddBillModalOpen(true)}
              selectedDate={selectedDate}
            />
          </div>

          <IncomePanel
            incomes={dashboardData.incomes}
            currentDate={selectedDate}
            onAddIncome={() => setIsAddIncomeModalOpen(true)}
          />
        </div>

        {/* Calendar and Notifications */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <CalendarView
            bills={dashboardData.bills}
            incomes={dashboardData.incomes}
          />

          <div className="space-y-6">
            {userId && <NotificationsPanel
              notifications={notifications || []}
              userId={userId}
              onAddBill={() => setIsAddBillModalOpen(true)}
              onAddIncome={() => setIsAddIncomeModalOpen(true)}
              onViewReports={handleViewReports}
              onExportData={handleExportData}
            />}
          </div>
        </div>
      </main >

      {/* Modals */}
      {
        userId && <AddBillModal
          isOpen={isAddBillModalOpen}
          onClose={() => setIsAddBillModalOpen(false)}
          categories={dashboardData.categories}
          userId={userId}
        />
      }

      {
        userId && <AddIncomeModal
          isOpen={isAddIncomeModalOpen}
          onClose={() => setIsAddIncomeModalOpen(false)}
          userId={userId}
        />
      }

    </div >
  );
}
