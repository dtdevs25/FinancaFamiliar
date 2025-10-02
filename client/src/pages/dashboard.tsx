import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useUserId } from "@/contexts/AuthContext";
import type { Bill, Income, Category, Notification } from "@shared/schema";
import FinancialSummaryCards from "@/components/dashboard/FinancialSummaryCards";
import ChartsSection from "@/components/dashboard/ChartsSection";
import BillsTable from "@/components/dashboard/BillsTable";
import IncomePanel from "@/components/dashboard/IncomePanel";
import CalendarView from "@/components/dashboard/CalendarView";
import NotificationsPanel from "@/components/dashboard/NotificationsPanel";
import AIAssistant from "@/components/dashboard/AIAssistant";
import AddBillModal from "@/components/modals/AddBillModal";
import AddIncomeModal from "@/components/modals/AddIncomeModal";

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
}

export default function Dashboard() {
  const [isAddBillModalOpen, setIsAddBillModalOpen] = useState(false);
  const [isAddIncomeModalOpen, setIsAddIncomeModalOpen] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  
  const userId = useUserId();

  const handleViewReports = () => {
    setLocation('/relatorios');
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
    queryKey: ["/api/dashboard"],
    enabled: !!userId,
    refetchInterval: 30000, // Refresh every 30 seconds
    retry: (failureCount, error: any) => {
      // Retry up to 3 times for 401 errors (authentication issues)
      if (error?.message?.includes('401') && failureCount < 3) {
        return true;
      }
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
    <div className="pb-safe">
      
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header with AI Assistant */}
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-6">
            <div>
              <h2 className="text-3xl font-bold text-foreground mb-2">Olá, Daniel!</h2>
              <p className="text-muted-foreground">
                Aqui está o resumo financeiro da sua família em {new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
              </p>
            </div>
            
            {userId && <AIAssistant userId={userId} />}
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
            />
          </div>
          
          <IncomePanel 
            incomes={dashboardData.incomes}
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
      </main>

      {/* Modals */}
      {userId && <AddBillModal 
        isOpen={isAddBillModalOpen}
        onClose={() => setIsAddBillModalOpen(false)}
        categories={dashboardData.categories}
        userId={userId}
      />}
      
      {userId && <AddIncomeModal 
        isOpen={isAddIncomeModalOpen}
        onClose={() => setIsAddIncomeModalOpen(false)}
        userId={userId}
      />}

    </div>
  );
}
