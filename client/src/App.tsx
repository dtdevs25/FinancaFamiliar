import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import MainLayout from "@/components/layout/MainLayout";
import Dashboard from "@/pages/dashboard";
import ContasPage from "@/pages/contas";
import RelatoriosPage from "@/pages/relatorios";
import CalendarioPage from "@/pages/calendario";
import NotificacoesPage from "@/pages/notificacoes";
import PerfilPage from "@/pages/perfil";
import ConfiguracoesPage from "@/pages/configuracoes";
import LogsPage from "@/pages/logs";
import IncomePage from "@/pages/incomes";
import NotFound from "@/pages/not-found";
import AuthPage from "@/pages/auth-page";
import ResetPasswordPage from "@/pages/reset-password";
import { AuthProvider } from "@/contexts/AuthContext";
import { useAuth } from "@/hooks/useAuth";
import { ProtectedRoute } from "@/lib/protected-route";



function Router() {
  return (
    <Switch>
      <Route path="/auth" component={AuthPage} />
      <Route path="/reset-password" component={ResetPasswordPage} />
      <ProtectedRoute path="/" component={() => (
        <MainLayout>
          <Dashboard />
        </MainLayout>
      )} />
      <ProtectedRoute path="/dashboard" component={() => (
        <MainLayout>
          <Dashboard />
        </MainLayout>
      )} />
      <ProtectedRoute path="/contas" component={() => (
        <MainLayout>
          <ContasPage />
        </MainLayout>
      )} />
      <ProtectedRoute path="/relatorios" component={() => (
        <MainLayout>
          <RelatoriosPage />
        </MainLayout>
      )} />
      <ProtectedRoute path="/calendario" component={() => (
        <MainLayout>
          <CalendarioPage />
        </MainLayout>
      )} />
      <ProtectedRoute path="/notificacoes" component={() => (
        <MainLayout>
          <NotificacoesPage />
        </MainLayout>
      )} />
      <ProtectedRoute path="/perfil" component={() => (
        <MainLayout>
          <PerfilPage />
        </MainLayout>
      )} />
      <ProtectedRoute path="/configuracoes" component={() => (
        <MainLayout>
          <ConfiguracoesPage />
        </MainLayout>
      )} />
      <ProtectedRoute path="/logs" component={() => (
        <MainLayout>
          <LogsPage />
        </MainLayout>
      )} />
      <ProtectedRoute path="/receitas" component={() => (
        <MainLayout>
          <IncomePage />
        </MainLayout>
      )} />
      <Route component={NotFound} />
    </Switch>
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
