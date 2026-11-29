import { lazy, Suspense } from "react";
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import MainLayout from "@/components/layout/MainLayout";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/lib/protected-route";

// Code-splitting por rota para carregamento inicial muito mais rápido
const Dashboard = lazy(() => import("@/pages/dashboard"));
const ContasPage = lazy(() => import("@/pages/contas"));
const RelatoriosPage = lazy(() => import("@/pages/relatorios"));
const CalendarioPage = lazy(() => import("@/pages/calendario"));
const NotificacoesPage = lazy(() => import("@/pages/notificacoes"));
const PerfilPage = lazy(() => import("@/pages/perfil"));
const ConfiguracoesPage = lazy(() => import("@/pages/configuracoes"));
const LogsPage = lazy(() => import("@/pages/logs"));
const IncomePage = lazy(() => import("@/pages/incomes"));
const NotFound = lazy(() => import("@/pages/not-found"));
const AuthPage = lazy(() => import("@/pages/auth-page"));
const ResetPasswordPage = lazy(() => import("@/pages/reset-password"));

function PageFallback() {
  return (
    <div className="p-6 space-y-6 animate-pulse">
      <div className="h-8 w-56 rounded-lg bg-muted" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-xl bg-muted/70" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-72 rounded-xl bg-muted/60" />
        <div className="h-72 rounded-xl bg-muted/60" />
      </div>
    </div>
  );
}

function withLayout(Component: React.ComponentType) {
  return () => (
    <MainLayout>
      <Suspense fallback={<PageFallback />}>
        <Component />
      </Suspense>
    </MainLayout>
  );
}

const DashboardView = withLayout(Dashboard);
const ContasView = withLayout(ContasPage);
const RelatoriosView = withLayout(RelatoriosPage);
const CalendarioView = withLayout(CalendarioPage);
const NotificacoesView = withLayout(NotificacoesPage);
const PerfilView = withLayout(PerfilPage);
const ConfiguracoesView = withLayout(ConfiguracoesPage);
const LogsView = withLayout(LogsPage);
const IncomeView = withLayout(IncomePage);

function Router() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Switch>
        <Route path="/auth" component={AuthPage} />
        <Route path="/reset-password" component={ResetPasswordPage} />
        <ProtectedRoute path="/" component={DashboardView} />
        <ProtectedRoute path="/dashboard" component={DashboardView} />
        <ProtectedRoute path="/contas" component={ContasView} />
        <ProtectedRoute path="/relatorios" component={RelatoriosView} />
        <ProtectedRoute path="/calendario" component={CalendarioView} />
        <ProtectedRoute path="/notificacoes" component={NotificacoesView} />
        <ProtectedRoute path="/perfil" component={PerfilView} />
        <ProtectedRoute path="/configuracoes" component={ConfiguracoesView} />
        <ProtectedRoute path="/logs" component={LogsView} />
        <ProtectedRoute path="/receitas" component={IncomeView} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <AuthProvider>
          <Router />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
