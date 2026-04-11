import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/useAuth";

export default function NotificacoesPage() {
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const userId = user?.id ? String(user.id) : "0";

  interface Notification {
    id: string;
    title: string;
    message: string;
    type: string;
    isRead: boolean;
    createdAt: string;
  }

  const { data: notifications = [] } = useQuery<Notification[]>({
    queryKey: ["/api/notifications", userId],
    queryFn: async () => {
      const response = await apiRequest("GET", "/api/notifications");
      return response.json();
    },
    refetchInterval: 30000,
  });

  const markAsReadMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      const response = await apiRequest("PATCH", `/api/notifications/${notificationId}/read`, {});
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications", userId] });
      toast({
        title: "Notificação marcada como lida",
        description: "A notificação foi atualizada com sucesso!",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao atualizar a notificação. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("PATCH", `/api/notifications/${userId}/read-all`, {});
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications", userId] });
      toast({
        title: "Todas as notificações marcadas como lidas",
        description: "Suas notificações foram atualizadas!",
      });
    },
  });

  const filteredNotifications = notifications.filter((notification: Notification) => {
    if (filter === "unread") return !notification.isRead;
    if (filter === "read") return notification.isRead;
    return true;
  });

  const unreadCount = notifications.filter((n: Notification) => !n.isRead).length;

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "warning": return "fas fa-exclamation-triangle text-yellow-500";
      case "error": return "fas fa-times-circle text-red-500";
      case "success": return "fas fa-check-circle text-green-500";
      case "info": return "fas fa-info-circle text-blue-500";
      default: return "fas fa-bell text-gray-500";
    }
  };

  const getNotificationBorderColor = (type: string) => {
    switch (type) {
      case "warning": return "border-l-yellow-500";
      case "error": return "border-l-red-500";
      case "success": return "border-l-green-500";
      case "info": return "border-l-blue-500";
      default: return "border-l-gray-500";
    }
  };

  const getNotificationGradient = (type: string) => {
    switch (type) {
      case "warning": return "from-yellow-50 to-orange-50";
      case "error": return "from-red-50 to-pink-50";
      case "success": return "from-green-50 to-emerald-50";
      case "info": return "from-blue-50 to-indigo-50";
      default: return "from-gray-50 to-slate-50";
    }
  };

  const getNotificationIconBg = (type: string) => {
    switch (type) {
      case "warning": return "bg-yellow-100 dark:bg-yellow-900/20";
      case "error": return "bg-red-100 dark:bg-red-900/20";
      case "success": return "bg-green-100 dark:bg-green-900/20";
      case "info": return "bg-blue-100 dark:bg-blue-900/20";
      default: return "bg-gray-100 dark:bg-gray-900/20";
    }
  };

  const NotificationCard = ({ notification }: { notification: Notification }) => (
    <div className={`bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden hover:shadow-xl transition-all duration-300 ${!notification.isRead ? 'border-2 border-blue-200 dark:border-blue-700' : ''}`}>
      <div className={`bg-gradient-to-r ${getNotificationGradient(notification.type)} dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700`}>
        <div className="flex items-center gap-3">
          <div className={`p-2 ${getNotificationIconBg(notification.type)} rounded-lg`}>
            <i className={`${getNotificationIcon(notification.type)} text-lg`}></i>
          </div>
          <div className="flex-1">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{notification.title}</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400">{notification.message}</p>
          </div>
          {!notification.isRead && (
            <Badge variant="destructive" className="text-xs">Nova</Badge>
          )}
        </div>
      </div>
      <div className="p-6">
        <div className="flex items-center justify-between">
          <div className="text-xs text-muted-foreground">
            {new Date(notification.createdAt).toLocaleString('pt-BR')}
          </div>
          {!notification.isRead && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => markAsReadMutation.mutate(notification.id)}
              disabled={markAsReadMutation.isPending}
            >
              Marcar como lida
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-6 py-8">
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-6">
            <div>
              <h1 className="text-3xl font-bold text-foreground mb-2">Notificações</h1>
              <p className="text-muted-foreground">
                Acompanhe alertas importantes sobre suas finanças
              </p>
            </div>

            <div className="flex items-center space-x-4">
              <Badge variant="outline" className="text-sm">
                {unreadCount} não lida{unreadCount !== 1 ? 's' : ''}
              </Badge>

              {unreadCount > 0 && (
                <Button
                  variant="outline"
                  onClick={() => markAllAsReadMutation.mutate()}
                  disabled={markAllAsReadMutation.isPending}
                >
                  Marcar todas como lidas
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Estatísticas de notificações - Moved to top */}
        {notifications.length > 0 && (
          <div className="mb-8 grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 dark:bg-blue-900/20 rounded-lg">
                    <i className="fas fa-bell text-lg text-blue-600 dark:text-blue-400"></i>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground">Total</h3>
                    <div className="text-2xl font-bold text-blue-600">
                      {notifications.length}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-yellow-50 to-orange-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-yellow-100 dark:bg-yellow-900/20 rounded-lg">
                    <i className="fas fa-exclamation-triangle text-lg text-yellow-600 dark:text-yellow-400"></i>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground">Avisos</h3>
                    <div className="text-2xl font-bold text-yellow-600">
                      {notifications.filter((n: any) => n.type === 'warning').length}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-green-100 dark:bg-green-900/20 rounded-lg">
                    <i className="fas fa-check-circle text-lg text-green-600 dark:text-green-400"></i>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground">Sucessos</h3>
                    <div className="text-2xl font-bold text-green-600">
                      {notifications.filter((n: any) => n.type === 'success').length}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-red-50 to-pink-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-red-100 dark:bg-red-900/20 rounded-lg">
                    <i className="fas fa-exclamation-circle text-lg text-red-600 dark:text-red-400"></i>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground">Críticos</h3>
                    <div className="text-2xl font-bold text-red-600">
                      {notifications.filter((n: any) => n.type === 'error').length}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <Tabs value={filter} onValueChange={(value: any) => setFilter(value)} className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="all">
              Todas ({notifications.length})
            </TabsTrigger>
            <TabsTrigger value="unread">
              Não lidas ({unreadCount})
            </TabsTrigger>
            <TabsTrigger value="read">
              Lidas ({notifications.length - unreadCount})
            </TabsTrigger>
          </TabsList>

          <TabsContent value={filter} className="mt-6">
            <div className="space-y-4">
              {filteredNotifications.length > 0 ? (
                filteredNotifications.map((notification: any) => (
                  <NotificationCard key={notification.id} notification={notification} />
                ))
              ) : (
                <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
                  <div className="bg-gradient-to-r from-gray-50 to-slate-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-gray-100 dark:bg-gray-900/20 rounded-lg">
                        <i className="fas fa-bell-slash text-lg text-gray-600 dark:text-gray-400"></i>
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                          {filter === "unread"
                            ? "Nenhuma notificação não lida"
                            : filter === "read"
                              ? "Nenhuma notificação lida"
                              : "Nenhuma notificação encontrada"
                          }
                        </h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          {filter === "all"
                            ? "Você está em dia! Não há notificações no momento."
                            : filter === "unread"
                              ? "Todas as suas notificações foram lidas."
                              : "Você ainda não leu nenhuma notificação."
                          }
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-center justify-center py-12">
                    <div className="text-center text-muted-foreground">
                      <i className="fas fa-bell-slash text-4xl mb-4"></i>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>


      </div>
    </div>
  );
}