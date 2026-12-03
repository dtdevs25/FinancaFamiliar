import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/useAuth";
import { MessageSquare, CheckCircle2, AlertTriangle, XCircle, Clock, BellOff } from "lucide-react";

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
        description: "A notificação foi atualizada.",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao atualizar a notificação.",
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
        title: "Todas marcadas como lidas",
        description: "Histórico de envios atualizado.",
      });
    },
  });

  const filteredNotifications = notifications.filter((notification: Notification) => {
    if (filter === "unread") return !notification.isRead;
    if (filter === "read") return notification.isRead;
    return true;
  });

  const unreadCount = notifications.filter((n: Notification) => !n.isRead).length;
  const successCount = notifications.filter((n: Notification) => n.type === "success").length;
  const errorCount = notifications.filter((n: Notification) => n.type === "error").length;

  const renderIcon = (type: string) => {
    switch (type) {
      case "success":
        return <CheckCircle2 className="w-5 h-5 text-emerald-400" />;
      case "error":
        return <XCircle className="w-5 h-5 text-rose-400" />;
      case "warning":
        return <AlertTriangle className="w-5 h-5 text-amber-400" />;
      default:
        return <MessageSquare className="w-5 h-5 text-[#f3dc88]" />;
    }
  };

  const getAccentBorder = (type: string) => {
    switch (type) {
      case "success":
        return "bg-emerald-500";
      case "error":
        return "bg-rose-500";
      case "warning":
        return "bg-amber-500";
      default:
        return "bg-[#d4af37]";
    }
  };

  const NotificationCard = ({ notification }: { notification: Notification }) => (
    <div
      className={`glass rounded-2xl overflow-hidden transition-all duration-300 relative border ${
        !notification.isRead
          ? "border-[#d4af37]/50 shadow-[0_0_20px_rgba(212,175,55,0.12)]"
          : "border-[#d4af37]/20"
      }`}
    >
      <div className={`absolute top-0 left-0 w-1 h-full ${getAccentBorder(notification.type)}`} />
      <div className="px-6 py-5 bg-[#1b0b33]/50">
        <div className="flex items-start gap-4">
          <div className="p-2.5 rounded-xl bg-white/5 border border-[#d4af37]/25 shrink-0 mt-0.5">
            {renderIcon(notification.type)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-base font-bold text-white tracking-tight">
                {notification.title}
              </h3>
              {!notification.isRead && (
                <Badge className="bg-[#d4af37]/20 text-[#f3dc88] border border-[#d4af37]/40 font-bold text-[10px] uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                  Nova
                </Badge>
              )}
            </div>
            <p className="text-sm text-purple-100/85 mt-2 whitespace-pre-line leading-relaxed">
              {notification.message}
            </p>
          </div>
        </div>
      </div>
      <div className="px-6 py-3 bg-black/25 border-t border-white/5 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-purple-200/60">
          <Clock className="w-3.5 h-3.5" />
          {new Date(notification.createdAt).toLocaleString("pt-BR")}
        </div>
        {!notification.isRead && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => markAsReadMutation.mutate(notification.id)}
            disabled={markAsReadMutation.isPending}
            className="h-7 px-3 rounded-full border-[#d4af37]/30 bg-white/5 text-[#f3dc88] text-[11px] font-semibold hover:bg-[#d4af37]/20"
          >
            Marcar lida
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6 pt-10 lg:pt-0">
        <div className="space-y-1">
          <h1 className="text-3xl font-black text-foreground tracking-tight flex items-center gap-3">
            <MessageSquare className="w-7 h-7 text-[#d4af37]" />
            Notificações WhatsApp
          </h1>
          <p className="text-sm text-muted-foreground font-medium">
            Histórico de lembretes automáticos enviados pelo sistema no WhatsApp
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Badge className="bg-[#d4af37]/15 text-[#f3dc88] border border-[#d4af37]/30 font-bold text-xs px-4 py-1.5 rounded-full">
            {unreadCount} não lida{unreadCount !== 1 ? "s" : ""}
          </Badge>

          {unreadCount > 0 && (
            <Button
              variant="outline"
              onClick={() => markAllAsReadMutation.mutate()}
              disabled={markAllAsReadMutation.isPending}
              className="h-9 px-5 rounded-full border-[#d4af37]/40 bg-white/5 text-[#f3dc88] text-xs font-bold hover:bg-[#d4af37]/20 transition-all"
            >
              Marcar todas lidas
            </Button>
          )}
        </div>
      </div>

      {notifications.length > 0 && (
        <div className="mb-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="glass rounded-2xl border border-[#d4af37]/25 px-5 py-4 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-[#d4af37]" />
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
              Total de envios
            </p>
            <div className="text-2xl font-black text-white">{notifications.length}</div>
          </div>

          <div className="glass rounded-2xl border border-emerald-500/25 px-5 py-4 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500" />
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
              Entregues
            </p>
            <div className="text-2xl font-black text-emerald-400">{successCount}</div>
          </div>

          <div className="glass rounded-2xl border border-rose-500/25 px-5 py-4 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-rose-500" />
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
              Falhas
            </p>
            <div className="text-2xl font-black text-rose-400">{errorCount}</div>
          </div>
        </div>
      )}

      <Tabs value={filter} onValueChange={(value: any) => setFilter(value)} className="w-full">
        <TabsList className="flex bg-[#1b0b33]/60 p-1 rounded-2xl border border-[#d4af37]/25 h-auto gap-1 mb-6">
          <TabsTrigger
            value="all"
            className="flex-1 rounded-xl font-bold text-xs uppercase tracking-wider py-2.5 data-[state=active]:bg-[#d4af37]/20 data-[state=active]:text-[#f3dc88] transition-all"
          >
            Todas ({notifications.length})
          </TabsTrigger>
          <TabsTrigger
            value="unread"
            className="flex-1 rounded-xl font-bold text-xs uppercase tracking-wider py-2.5 data-[state=active]:bg-[#d4af37]/20 data-[state=active]:text-[#f3dc88] transition-all"
          >
            Não lidas ({unreadCount})
          </TabsTrigger>
          <TabsTrigger
            value="read"
            className="flex-1 rounded-xl font-bold text-xs uppercase tracking-wider py-2.5 data-[state=active]:bg-[#d4af37]/20 data-[state=active]:text-[#f3dc88] transition-all"
          >
            Lidas ({notifications.length - unreadCount})
          </TabsTrigger>
        </TabsList>

        <TabsContent value={filter} className="mt-4">
          <div className="space-y-4">
            {filteredNotifications.length > 0 ? (
              filteredNotifications.map((notification: any) => (
                <NotificationCard key={notification.id} notification={notification} />
              ))
            ) : (
              <div className="glass rounded-2xl border border-[#d4af37]/25 px-6 py-12 text-center">
                <div className="w-12 h-12 rounded-full bg-[#d4af37]/15 border border-[#d4af37]/30 flex items-center justify-center mx-auto mb-4">
                  <BellOff className="w-6 h-6 text-[#f3dc88]" />
                </div>
                <h3 className="text-lg font-bold text-white mb-1">
                  {filter === "unread"
                    ? "Nenhuma notificação pendente"
                    : filter === "read"
                      ? "Nenhum histórico lido"
                      : "Nenhum envio automático registrado"}
                </h3>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Sempre que o sistema disparar um lembrete automático de contas pelo WhatsApp, ele aparecerá registrado aqui.
                </p>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
