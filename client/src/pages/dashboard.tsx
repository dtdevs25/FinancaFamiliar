import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useUserId } from "@/contexts/AuthContext";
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
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";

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
      const response = await fetch(`/api/dashboard?month=${selectedDate.getMonth()}&year=${selectedDate.getFullYear()}&period=${period}`);
      if (!response.ok) throw new Error("Network response was not ok");
      return response.json();
    },
    enabled: !!userId,
    refetchInterval: 30000,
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
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-muted rounded w-1/3"></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 bg-muted rounded-xl"></div>
            ))}
          </div>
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
        {/* Header with AI Assistant */}
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between mb-6 gap-4">
            <div>
              <h2 className="text-3xl font-bold text-foreground mb-2">Olá, Daniel!</h2>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <p className="text-muted-foreground mr-2">
                  Visualizar por:
                </p>

                <div className="flex items-center gap-2 bg-card p-1 rounded-md border shadow-sm">
                  <Select
                    value={period}
                    onValueChange={(val: any) => setPeriod(val)}
                  >
                    <SelectTrigger className="h-7 w-[110px] border-0 focus:ring-0 font-medium">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Mensal</SelectItem>
                      <SelectItem value="quarterly">Trimestral</SelectItem>
                      <SelectItem value="semester">Semestral</SelectItem>
                      <SelectItem value="yearly">Anual</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="w-px h-4 bg-border mx-1" />

                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => {
                      const newDate = new Date(selectedDate);
                      if (period === 'yearly') newDate.setFullYear(newDate.getFullYear() - 1);
                      else if (period === 'semester') newDate.setMonth(newDate.getMonth() - 6);
                      else if (period === 'quarterly') newDate.setMonth(newDate.getMonth() - 3);
                      else newDate.setMonth(newDate.getMonth() - 1);
                      setSelectedDate(newDate);
                    }}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>

                  {period === 'monthly' && (
                    <Select
                      value={selectedDate.getMonth().toString()}
                      onValueChange={(val) => {
                        const newDate = new Date(selectedDate);
                        newDate.setMonth(parseInt(val));
                        setSelectedDate(newDate);
                      }}
                    >
                      <SelectTrigger className="h-7 w-[130px] border-0 focus:ring-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 12 }).map((_, i) => (
                          <SelectItem key={i} value={i.toString()}>
                            {format(new Date(2024, i, 1), "MMMM", { locale: ptBR })}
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
                      <SelectTrigger className="h-7 w-[130px] border-0 focus:ring-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">1º Trimestre</SelectItem>
                        <SelectItem value="1">2º Trimestre</SelectItem>
                        <SelectItem value="2">3º Trimestre</SelectItem>
                        <SelectItem value="3">4º Trimestre</SelectItem>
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
                      <SelectTrigger className="h-7 w-[130px] border-0 focus:ring-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">1º Semestre</SelectItem>
                        <SelectItem value="1">2º Semestre</SelectItem>
                      </SelectContent>
                    </Select>
                  )}

                  <Select
                    value={selectedDate.getFullYear().toString()}
                    onValueChange={(val) => {
                      const newDate = new Date(selectedDate);
                      newDate.setFullYear(parseInt(val));
                      setSelectedDate(newDate);
                    }}
                  >
                    <SelectTrigger className="h-7 w-[90px] border-0 focus:ring-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 5 }).map((_, i) => {
                        const year = new Date().getFullYear() - 2 + i;
                        return (
                          <SelectItem key={year} value={year.toString()}>
                            {year}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>

                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => {
                      const newDate = new Date(selectedDate);
                      if (period === 'yearly') newDate.setFullYear(newDate.getFullYear() + 1);
                      else if (period === 'semester') newDate.setMonth(newDate.getMonth() + 6);
                      else if (period === 'quarterly') newDate.setMonth(newDate.getMonth() + 3);
                      else newDate.setMonth(newDate.getMonth() + 1);
                      setSelectedDate(newDate);
                    }}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={handleSync}
                className="bg-white dark:bg-gray-800"
              >
                <Calendar className="w-4 h-4 mr-2" />
                Sincronizar
              </Button>
              {userId && <AIAssistant userId={userId} />}
            </div>
          </div>
        </div>


        {/* Financial Summary Cards */}
        <FinancialSummaryCards data={dashboardData} />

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
