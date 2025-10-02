import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { 
  Settings, 
  Bell, 
  Shield, 
  Database, 
  Key,
  Download,
  Upload,
  Trash2,
  Eye,
  EyeOff,
  Save
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export default function ConfiguracoesPage() {
  const [showApiKey, setShowApiKey] = useState(false);
  const [showSendGridKey, setShowSendGridKey] = useState(false);
  const [showWebhookUrl, setShowWebhookUrl] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  // Load user settings from backend
  const { data: userSettings, isLoading } = useQuery({
    queryKey: ["/api/settings"],
    enabled: true,
  });

  // Settings state - initialize with loaded data or defaults
  const [settings, setSettings] = useState({
    notifications: {
      emailReminders: true,
      pushNotifications: true,
      weeklyReports: false,
      billReminders: true,
      overdueAlerts: true,
    },
    privacy: {
      dataSharing: false,
      analytics: true,
      cookieConsent: true,
    },
    integrations: {
      openaiApiKey: "",
      sendgridApiKey: "",
      webhookUrl: "",
    }
  });

  // Update local state when backend data loads
  useEffect(() => {
    if (userSettings) {
      setSettings({
        notifications: (userSettings as any)?.notifications || {
          emailReminders: true,
          pushNotifications: true,
          weeklyReports: false,
          billReminders: true,
          overdueAlerts: true,
        },
        privacy: (userSettings as any)?.privacy || {
          dataSharing: false,
          analytics: true,
          cookieConsent: true,
        },
        integrations: (userSettings as any)?.integrations || {
          openaiApiKey: "",
          sendgridApiKey: "",
          webhookUrl: "",
        },
      });
    }
  }, [userSettings]);

  // Save settings mutation
  const saveSettingsMutation = useMutation({
    mutationFn: async (settingsData: any) => {
      return apiRequest("PUT", "/api/settings", settingsData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      toast({
        title: "Configurações salvas!",
        description: "Suas preferências foram atualizadas com sucesso.",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao salvar configurações. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  // Export data mutation
  const exportDataMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("GET", "/api/export");
    },
    onSuccess: async (response) => {
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `finanfamily-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      
      toast({
        title: "Exportação concluída!",
        description: "Seus dados foram exportados com sucesso.",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao exportar dados. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  // Import data mutation
  const importDataMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiRequest("POST", "/api/import", { data });
    },
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast({
        title: "Importação concluída!",
        description: "Seus dados foram importados com sucesso.",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao importar dados. Verifique o arquivo e tente novamente.",
        variant: "destructive",
      });
    },
  });

  // Delete all data mutation
  const deleteDataMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("DELETE", "/api/user");
    },
    onSuccess: () => {
      toast({
        title: "Dados excluídos",
        description: "Todos os seus dados foram removidos permanentemente.",
      });
      // Redirect to login using SPA navigation
      setLocation("/");
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao excluir dados. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    saveSettingsMutation.mutate(settings);
  };

  const handleExportData = () => {
    exportDataMutation.mutate();
  };

  const handleImportData = () => {
    // Create file input for import
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            const data = JSON.parse(e.target?.result as string);
            importDataMutation.mutate(data);
          } catch (error) {
            toast({
              title: "Erro",
              description: "Arquivo JSON inválido. Verifique o formato e tente novamente.",
              variant: "destructive",
            });
          }
        };
        reader.readAsText(file);
      }
    };
    input.click();
  };

  const handleDeleteAllData = () => {
    setShowDeleteDialog(true);
  };

  const confirmDeleteAllData = () => {
    deleteDataMutation.mutate();
    setShowDeleteDialog(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="space-y-8">
        {/* Header */}
        <div className="text-left">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Configurações</h1>
          <p className="text-gray-600 dark:text-gray-400 mt-2">
            Gerencie suas preferências e configurações da aplicação
          </p>
        </div>

        {/* Cards Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Notificações Card */}
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
            <div className="bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/20 rounded-lg">
                  <Bell className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Notificações</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Configure quando e como você deseja ser notificado</p>
                </div>
              </div>
            </div>

            <div className="p-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-base">Lembretes por Email</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Receba lembretes de contas por email
                    </p>
                  </div>
                  <Switch
                    checked={settings.notifications.emailReminders}
                    onCheckedChange={(checked) => 
                      setSettings(prev => ({ 
                        ...prev, 
                        notifications: { ...prev.notifications, emailReminders: checked } 
                      }))
                    }
                    data-testid="switch-email-reminders"
                  />
                </div>

                <Separator />

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-base">Notificações Push</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Notificações em tempo real no navegador
                    </p>
                  </div>
                  <Switch
                    checked={settings.notifications.pushNotifications}
                    onCheckedChange={(checked) => 
                      setSettings(prev => ({ 
                        ...prev, 
                        notifications: { ...prev.notifications, pushNotifications: checked } 
                      }))
                    }
                    data-testid="switch-push-notifications"
                  />
                </div>

                <Separator />

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-base">Relatórios Semanais</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Resumo financeiro semanal por email
                    </p>
                  </div>
                  <Switch
                    checked={settings.notifications.weeklyReports}
                    onCheckedChange={(checked) => 
                      setSettings(prev => ({ 
                        ...prev, 
                        notifications: { ...prev.notifications, weeklyReports: checked } 
                      }))
                    }
                    data-testid="switch-weekly-reports"
                  />
                </div>

                <Separator />

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-base">Alertas de Vencimento</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Notificações de contas próximas ao vencimento
                    </p>
                  </div>
                  <Switch
                    checked={settings.notifications.billReminders}
                    onCheckedChange={(checked) => 
                      setSettings(prev => ({ 
                        ...prev, 
                        notifications: { ...prev.notifications, billReminders: checked } 
                      }))
                    }
                    data-testid="switch-bill-reminders"
                  />
                </div>

                <Separator />

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-base">Alertas de Atraso</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Notificações de contas em atraso
                    </p>
                  </div>
                  <Switch
                    checked={settings.notifications.overdueAlerts}
                    onCheckedChange={(checked) => 
                      setSettings(prev => ({ 
                        ...prev, 
                        notifications: { ...prev.notifications, overdueAlerts: checked } 
                      }))
                    }
                    data-testid="switch-overdue-alerts"
                  />
                </div>

                <div className="flex justify-end pt-4">
                  <Button 
                    onClick={handleSave} 
                    disabled={saveSettingsMutation.isPending || isLoading}
                    data-testid="button-save-notifications"
                  >
                    <Save size={16} className="mr-2" />
                    {saveSettingsMutation.isPending ? "Salvando..." : "Salvar Configurações"}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Privacidade Card */}
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
            <div className="bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/20 rounded-lg">
                  <Shield className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Privacidade</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Configure suas preferências de privacidade</p>
                </div>
              </div>
            </div>

            <div className="p-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-base">Compartilhamento de Dados</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Permitir compartilhamento anônimo de dados para melhorias
                    </p>
                  </div>
                  <Switch
                    checked={settings.privacy.dataSharing}
                    onCheckedChange={(checked) => 
                      setSettings(prev => ({ 
                        ...prev, 
                        privacy: { ...prev.privacy, dataSharing: checked } 
                      }))
                    }
                    data-testid="switch-data-sharing"
                  />
                </div>

                <Separator />

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-base">Analytics</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Permitir coleta de dados de uso para melhorias
                    </p>
                  </div>
                  <Switch
                    checked={settings.privacy.analytics}
                    onCheckedChange={(checked) => 
                      setSettings(prev => ({ 
                        ...prev, 
                        privacy: { ...prev.privacy, analytics: checked } 
                      }))
                    }
                    data-testid="switch-analytics"
                  />
                </div>

                <div className="flex justify-end pt-4">
                  <Button 
                    onClick={handleSave} 
                    disabled={saveSettingsMutation.isPending || isLoading}
                    data-testid="button-save-privacy"
                  >
                    <Save size={16} className="mr-2" />
                    {saveSettingsMutation.isPending ? "Salvando..." : "Salvar Configurações"}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Integrações Card */}
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
            <div className="bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/20 rounded-lg">
                  <Key className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Integrações</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Configure integrações com serviços externos</p>
                </div>
              </div>
            </div>

            <div className="p-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="openai-api">Chave API OpenAI</Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type={showApiKey ? "text" : "password"}
                        placeholder="sk-..."
                        value={settings.integrations.openaiApiKey}
                        onChange={(e) => setSettings(prev => ({
                          ...prev,
                          integrations: { ...prev.integrations, openaiApiKey: e.target.value }
                        }))}
                        data-testid="input-openai-key"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="absolute right-0 top-0 h-full px-3"
                        onClick={() => setShowApiKey(!showApiKey)}
                      >
                        {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400">
                    Necessário para funcionalidades de IA. Mantenha sua chave segura.
                  </p>
                </div>

                <Separator />

                <div className="space-y-2">
                  <Label htmlFor="sendgrid-api">Chave API SendGrid</Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type={showSendGridKey ? "text" : "password"}
                        placeholder="SG...."
                        value={settings.integrations.sendgridApiKey}
                        onChange={(e) => setSettings(prev => ({
                          ...prev,
                          integrations: { ...prev.integrations, sendgridApiKey: e.target.value }
                        }))}
                        data-testid="input-sendgrid-key"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="absolute right-0 top-0 h-full px-3"
                        onClick={() => setShowSendGridKey(!showSendGridKey)}
                        data-testid="toggle-sendgrid-visibility"
                      >
                        {showSendGridKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400">
                    Para envio de emails de notificação e relatórios.
                  </p>
                </div>

                <Separator />

                <div className="space-y-2">
                  <Label htmlFor="webhook-url">URL do Webhook</Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type={showWebhookUrl ? "text" : "password"}
                        placeholder="https://..."
                        value={settings.integrations.webhookUrl}
                        onChange={(e) => setSettings(prev => ({
                          ...prev,
                          integrations: { ...prev.integrations, webhookUrl: e.target.value }
                        }))}
                        data-testid="input-webhook-url"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="absolute right-0 top-0 h-full px-3"
                        onClick={() => setShowWebhookUrl(!showWebhookUrl)}
                        data-testid="toggle-webhook-visibility"
                      >
                        {showWebhookUrl ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400">
                    Para receber notificações em sistemas externos.
                  </p>
                </div>

                <div className="flex justify-end pt-4">
                  <Button 
                    onClick={handleSave} 
                    disabled={saveSettingsMutation.isPending || isLoading}
                    data-testid="button-save-integrations"
                  >
                    <Save size={16} className="mr-2" />
                    {saveSettingsMutation.isPending ? "Salvando..." : "Salvar Configurações"}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Dados Card */}
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
            <div className="bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/20 rounded-lg">
                  <Database className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Dados</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Exporte, importe ou remova seus dados</p>
                </div>
              </div>
            </div>

            <div className="p-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 border border-gray-200 dark:border-gray-700 rounded-lg">
                  <div className="space-y-0.5">
                    <Label className="text-base">Exportar Dados</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Baixe todos os seus dados em formato JSON
                    </p>
                  </div>
                  <Button 
                    onClick={handleExportData} 
                    variant="outline" 
                    disabled={exportDataMutation.isPending}
                    data-testid="button-export-data"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    {exportDataMutation.isPending ? "Exportando..." : "Exportar"}
                  </Button>
                </div>

                <div className="flex items-center justify-between p-4 border border-gray-200 dark:border-gray-700 rounded-lg">
                  <div className="space-y-0.5">
                    <Label className="text-base">Importar Dados</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Restaure seus dados a partir de um backup
                    </p>
                  </div>
                  <Button 
                    onClick={handleImportData} 
                    variant="outline" 
                    disabled={importDataMutation.isPending}
                    data-testid="button-import-data"
                  >
                    <Upload className="w-4 h-4 mr-2" />
                    {importDataMutation.isPending ? "Importando..." : "Importar"}
                  </Button>
                </div>

                <div className="flex items-center justify-between p-4 border border-red-200 dark:border-red-800 rounded-lg bg-red-50/30 dark:bg-red-900/10">
                  <div className="space-y-0.5">
                    <Label className="text-base">Excluir Todos os Dados</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Remove permanentemente todos os seus dados
                    </p>
                  </div>
                  <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
                    <AlertDialogTrigger asChild>
                      <Button 
                        variant="destructive" 
                        disabled={deleteDataMutation.isPending}
                        data-testid="button-delete-all-data"
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        {deleteDataMutation.isPending ? "Excluindo..." : "Excluir Tudo"}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent data-testid="delete-all-dialog">
                      <AlertDialogHeader>
                        <AlertDialogTitle className="text-red-600" data-testid="dialog-title">
                          ⚠️ Excluir Todos os Dados
                        </AlertDialogTitle>
                        <AlertDialogDescription className="space-y-2" data-testid="dialog-description">
                          <p>
                            <strong>ATENÇÃO:</strong> Esta ação irá remover <strong>TODOS</strong> os seus dados permanentemente, incluindo:
                          </p>
                          <ul className="list-disc list-inside space-y-1 text-sm">
                            <li>Todas as contas e faturas</li>
                            <li>Histórico de transações</li>
                            <li>Relatórios e gráficos</li>
                            <li>Configurações personalizadas</li>
                            <li>Dados de perfil</li>
                          </ul>
                          <p className="font-semibold text-red-600 mt-4">
                            Esta ação NÃO PODE ser desfeita!
                          </p>
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel data-testid="dialog-cancel">Cancelar</AlertDialogCancel>
                        <AlertDialogAction 
                          onClick={confirmDeleteAllData}
                          className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
                          disabled={deleteDataMutation.isPending}
                          data-testid="dialog-confirm"
                        >
                          {deleteDataMutation.isPending ? "Excluindo..." : "Excluir Definitivamente"}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}