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
    <div className={`glass rounded-3xl shadow-lg border-white/40 overflow-hidden hover:shadow-xl transition-all duration-300 relative group ${!notification.isRead ? 'ring-2 ring-[#0a2342]/20' : ''}`}>
      {!notification.isRead && (
        <div className="absolute top-0 left-0 w-1.5 h-full bg-[#0a2342]"></div>
      )}
      <div className={`bg-gradient-to-r ${getNotificationGradient(notification.type)} dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40`}>
        <div className="flex items-center gap-4">
          <div className={`p-3 ${getNotificationIconBg(notification.type)} rounded-2xl border border-white/40 shadow-inner`}>
            <i className={`${getNotificationIcon(notification.type)} text-lg`}></i>
          </div>
          <div className="flex-1">
            <h3 className="text-lg font-black text-[#0a2342] dark:text-white uppercase tracking-tight">{notification.title}</h3>
            <p className="text-xs text-muted-foreground font-medium">{notification.message}</p>
          </div>
          {!notification.isRead && (
            <Badge className="bg-[#0a2342] text-white font-black text-[9px] uppercase tracking-tighter px-3 py-1 rounded-full animate-pulse italic">Nova</Badge>
          )}
        </div>
      </div>
      <div className="px-6 py-4 bg-white/30 dark:bg-black/10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground font-black uppercase tracking-widest opacity-70">
            <i className="far fa-clock"></i>
            {new Date(notification.createdAt).toLocaleString('pt-BR')}
          </div>
          {!notification.isRead && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => markAsReadMutation.mutate(notification.id)}
              disabled={markAsReadMutation.isPending}
              className="h-8 px-4 rounded-full glass border-white/40 text-[10px] font-black uppercase tracking-widest hover:bg-[#0a2342] hover:text-white transition-all"
            >
              Marcar lida
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6 pt-10 lg:pt-0">
          <div className="space-y-1">
            <h1 className="text-3xl font-black text-foreground tracking-tight flex items-center gap-3">
                <i className="fas fa-bell text-[#0a2342] dark:text-white"></i>
                Notificações
            </h1>
            <p className="text-sm text-muted-foreground font-medium">
                Acompanhe alertas importantes sobre suas finanças
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Badge className="bg-[#0a2342]/10 text-[#0a2342] dark:text-white border-[#0a2342]/20 font-black text-[10px] uppercase tracking-widest px-4 py-2 rounded-full">
              {unreadCount} pendente{unreadCount !== 1 ? 's' : ''}
            </Badge>

            {unreadCount > 0 && (
              <Button
                variant="outline"
                onClick={() => markAllAsReadMutation.mutate()}
                disabled={markAllAsReadMutation.isPending}
                className="h-10 px-6 rounded-full glass border-white/40 text-[10px] font-black uppercase tracking-widest hover:bg-[#0a2342] hover:text-white transition-all shadow-sm"
              >
                Ler todas
              </Button>
            )}
          </div>
        </div>

        {/* Estatísticas de notificações */}
        {notifications.length > 0 && (
          <div className="mb-8 grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="glass rounded-3xl shadow-md overflow-hidden relative group">
              <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
              <div className="bg-gradient-to-br from-blue-50/50 to-indigo-50/50 dark:from-white/5 dark:to-white/10 px-5 py-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-70 mb-1">Total</p>
                <div className="text-2xl font-black text-blue-600 tracking-tight italic">
                  {notifications.length}
                </div>
              </div>
            </div>

            <div className="glass rounded-3xl shadow-md overflow-hidden relative group">
              <div className="absolute top-0 left-0 w-1 h-full bg-yellow-500"></div>
              <div className="bg-gradient-to-br from-yellow-50/50 to-orange-50/50 dark:from-white/5 dark:to-white/10 px-5 py-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-70 mb-1">Avisos</p>
                <div className="text-2xl font-black text-yellow-600 tracking-tight italic">
                  {notifications.filter((n: any) => n.type === 'warning').length}
                </div>
              </div>
            </div>

            <div className="glass rounded-3xl shadow-md overflow-hidden relative group">
              <div className="absolute top-0 left-0 w-1 h-full bg-green-500"></div>
              <div className="bg-gradient-to-br from-green-50/50 to-emerald-50/50 dark:from-white/5 dark:to-white/10 px-5 py-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-70 mb-1">Sucessos</p>
                <div className="text-2xl font-black text-green-600 tracking-tight italic">
                  {notifications.filter((n: any) => n.type === 'success').length}
                </div>
              </div>
            </div>

            <div className="glass rounded-3xl shadow-md overflow-hidden relative group">
              <div className="absolute top-0 left-0 w-1 h-full bg-red-500"></div>
              <div className="bg-gradient-to-br from-red-50/50 to-pink-50/50 dark:from-white/5 dark:to-white/10 px-5 py-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-70 mb-1">Críticos</p>
                <div className="text-2xl font-black text-red-600 tracking-tight italic">
                  {notifications.filter((n: any) => n.type === 'error').length}
                </div>
              </div>
            </div>
          </div>
        )}

        <Tabs value={filter} onValueChange={(value: any) => setFilter(value)} className="w-full">
          <TabsList className="flex bg-white/40 dark:bg-black/20 p-1 rounded-2xl border border-white/20 h-auto gap-1 mb-8">
            <TabsTrigger value="all" className="flex-1 rounded-xl font-black text-[10px] uppercase tracking-widest py-3 data-[state=active]:bg-[#0a2342] data-[state=active]:text-white shadow-sm transition-all italic">Todas ({notifications.length})</TabsTrigger>
            <TabsTrigger value="unread" className="flex-1 rounded-xl font-black text-[10px] uppercase tracking-widest py-3 data-[state=active]:bg-[#0a2342] data-[state=active]:text-white shadow-sm transition-all italic">Não lidas ({unreadCount})</TabsTrigger>
            <TabsTrigger value="read" className="flex-1 rounded-xl font-black text-[10px] uppercase tracking-widest py-3 data-[state=active]:bg-[#0a2342] data-[state=active]:text-white shadow-sm transition-all italic">Lidas ({notifications.length - unreadCount})</TabsTrigger>
          </TabsList>

          <TabsContent value={filter} className="mt-6">
            <div className="space-y-6">
              {filteredNotifications.length > 0 ? (
                filteredNotifications.map((notification: any) => (
                  <NotificationCard key={notification.id} notification={notification} />
                ))
              ) : (
                <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden">
                  <div className="bg-gradient-to-r from-gray-50 to-slate-50 dark:from-white/5 dark:to-white/10 px-6 py-12 border-b border-white/40">
                    <div className="flex flex-col items-center justify-center text-center">
                      <div className="p-4 bg-[#0a2342]/10 rounded-full mb-4">
                        <i className="fas fa-bell-slash text-2xl text-[#0a2342] dark:text-white"></i>
                      </div>
                      <h3 className="text-xl font-black text-[#0a2342] dark:text-white uppercase tracking-tight mb-2">
                        {filter === "unread"
                          ? "Nenhum pendente"
                          : filter === "read"
                            ? "Nenhum histórico"
                            : "Caixa vazia"
                        }
                      </h3>
                      <p className="text-xs text-muted-foreground font-medium max-w-md">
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
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}