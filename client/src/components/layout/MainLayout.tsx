import React from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuBadge,
  SidebarProvider,
  SidebarTrigger,
  SidebarInset,
  useSidebar,
} from "@/components/ui/sidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useState } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/useAuth";
import {
  LayoutDashboard,
  FileText,
  TrendingUp,
  CalendarDays,
  BellRing,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  UserPen,
  Settings,
  LogOut,
  Eye,
  ScrollText,
  Wallet,
  Menu
} from "lucide-react";

interface MainLayoutProps {
  children: React.ReactNode;
}

// Botão flutuante de recolher/expandir a sidebar (bolinha)
function SidebarCollapseButton() {
  const { state, toggleSidebar, isMobile } = useSidebar();
  if (isMobile) return null;
  const isCollapsed = state === "collapsed";

  return (
    <button
      onClick={toggleSidebar}
      className="fixed z-[45] flex items-center justify-center w-7 h-7 rounded-full bg-white border border-border shadow-md hover:bg-accent transition-all duration-200"
      style={{
        // Posicionado um pouco abaixo do header (64px + 24px)
        top: "88px",
        // Metade pra dentro da navbar e metade pro conteúdo (w-7 = 28px -> metade = 14px)
        left: isCollapsed ? "calc(var(--sidebar-width-icon) - 14px)" : "calc(var(--sidebar-width) - 14px)",
      }}
      title={isCollapsed ? "Expandir menu" : "Recolher menu"}
    >
      {isCollapsed ? (
        <ChevronRight size={16} className="text-muted-foreground mr-0.5" />
      ) : (
        <ChevronLeft size={16} className="text-muted-foreground ml-0.5" />
      )}
    </button>
  );
}

// Componente interno que usa o hook useSidebar
function MainLayoutContent({ children }: MainLayoutProps) {
  const [location, setLocation] = useLocation();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { logoutMutation, user } = useAuth();
  const userId = user?.id ? String(user.id) : "0";
  const { isMobile, setOpenMobile, state, setOpen, toggleSidebar } = useSidebar();

  // Função de navegação que preserva o estado da sidebar COMPLETAMENTE
  const navigateToPage = React.useCallback((url: string) => {
    // Captura o estado atual da sidebar ANTES da navegação
    const currentSidebarState = state;

    // Navega para a nova página
    setLocation(url);

    // No mobile, fecha a sidebar após navegação (comportamento padrão esperado)
    if (isMobile) {
      setOpenMobile(false);
    }
    // No desktop, força a preservação do estado atual da sidebar
    // usando um setTimeout para garantir que aconteça após qualquer outro efeito
    else {
      setTimeout(() => {
        if (currentSidebarState === "collapsed") {
          setOpen(false);
        } else if (currentSidebarState === "expanded") {
          setOpen(true);
        }
      }, 0);
    }
  }, [setLocation, isMobile, setOpenMobile, setOpen, state]);

  const markNotificationMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      return apiRequest('PATCH', `/api/notifications/${notificationId}/read`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications", userId] });
    },
  });

  const markAllNotificationsAsReadMutation = useMutation({
    mutationFn: async () => {
      return apiRequest('PATCH', `/api/notifications/${userId}/read-all`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications", userId] });
    },
  });

  const markNotificationAsRead = (notificationId: string) => {
    markNotificationMutation.mutate(notificationId);
  };

  const markAllNotificationsAsRead = () => {
    markAllNotificationsAsReadMutation.mutate();
  };

  const { data: notifications } = useQuery({
    queryKey: ["/api/notifications", userId],
    queryFn: async () => {
      const response = await apiRequest("GET", "/api/notifications");
      return response.json();
    },
    refetchInterval: 30000,
  });

  const unreadCount = Array.isArray(notifications) ? notifications.filter((n: any) => !n.isRead).length : 0;

  const navigationItems = [
    {
      title: "Dashboard",
      url: "/",
      icon: LayoutDashboard,
      isActive: location === "/" || location === "/dashboard"
    },
    {
      title: "Contas",
      url: "/contas",
      icon: FileText,
      isActive: location === "/contas"
    },
    {
      title: "Receitas",
      url: "/receitas",
      icon: Wallet,
      isActive: location === "/receitas"
    },
    {
      title: "Relatórios",
      url: "/relatorios",
      icon: TrendingUp,
      isActive: location === "/relatorios"
    },
    {
      title: "Calendário",
      url: "/calendario",
      icon: CalendarDays,
      isActive: location === "/calendario"
    },
    {
      title: "Logs",
      url: "/logs",
      icon: ScrollText,
      isActive: location === "/logs"
    }
  ];

  // Páginas adicionais que não aparecem na sidebar mas precisam de título
  const allPageTitles = [
    ...navigationItems,
    {
      title: "Notificações",
      url: "/notificacoes",
      icon: BellRing,
      isActive: location === "/notificacoes"
    },
    {
      title: "Perfil",
      url: "/perfil",
      icon: UserPen,
      isActive: location === "/perfil"
    },
    {
      title: "Configurações",
      url: "/configuracoes",
      icon: Settings,
      isActive: location === "/configuracoes"
    }
  ];

const APP_FLOATING_DOLLARS = [
  { left: "6%", size: "text-3xl", duration: "19s", delay: "-3s", opacity: "0.07", sway: "16px", gold: true },
  { left: "16%", size: "text-xl", duration: "23s", delay: "-11s", opacity: "0.06", sway: "-14px", gold: false },
  { left: "27%", size: "text-4xl", duration: "25s", delay: "-6s", opacity: "0.07", sway: "20px", gold: true },
  { left: "39%", size: "text-2xl", duration: "18s", delay: "-14s", opacity: "0.06", sway: "-16px", gold: false },
  { left: "51%", size: "text-5xl", duration: "27s", delay: "-9s", opacity: "0.06", sway: "18px", gold: true },
  { left: "63%", size: "text-2xl", duration: "20s", delay: "-4s", opacity: "0.07", sway: "-12px", gold: false },
  { left: "74%", size: "text-4xl", duration: "24s", delay: "-16s", opacity: "0.07", sway: "16px", gold: true },
  { left: "85%", size: "text-xl", duration: "17s", delay: "-8s", opacity: "0.06", sway: "-14px", gold: false },
  { left: "93%", size: "text-3xl", duration: "22s", delay: "-12s", opacity: "0.07", sway: "14px", gold: true },
];

  return (
    <div className="flex flex-col min-h-screen w-full bg-[#0b0518] text-foreground">
      {/* HEADER FIXO DE FORA A FORA - Z-INDEX REDUZIDO PARA Z-40 PARA NÃO COBRIR MODAIS (Z-50) */}
      <header className="fixed top-0 left-0 right-0 z-40 flex h-16 shrink-0 items-center justify-between border-b border-purple-300/15 bg-[#120724]/85 backdrop-blur-xl px-4 shadow-[0_8px_30px_rgba(8,2,20,0.65)]">
        {/* Filete dourado sutil na base do header */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-[#d4af37]/50 to-transparent" />
        {/* Lado Esquerdo: Logo Completo */}
        <div className="flex items-center gap-2 h-full py-2">
          {isMobile && (
            <Button
              variant="ghost" 
              size="icon"
              onClick={() => toggleSidebar()}
              className="h-10 w-10 text-purple-100 hover:bg-purple-500/20 hover:text-[#e5c158]"
              data-testid="mobile-menu-trigger"
            >
              <Menu size={24} strokeWidth={2.5} />
            </Button>
          )}
          <img
            src="/logo/LogoCompleto.png?v=2"
            alt="Santos Finance"
            className="h-full object-contain max-h-12 drop-shadow-[0_2px_10px_rgba(212,175,55,0.22)]"
          />
        </div>

        {/* Lado Direito: Notificações e Sair */}
        <div className="flex items-center gap-3">
          {/* Sino de notificações com dropdown */}
          <DropdownMenu open={notificationsOpen} onOpenChange={setNotificationsOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="relative h-9 w-9 rounded-full text-purple-100 hover:bg-purple-500/20 hover:text-[#e5c158]"
                data-testid="notifications-button"
              >
                <BellRing size={16} />
                {unreadCount > 0 && (
                  <Badge
                    variant="destructive"
                    className="absolute -top-1 -right-1 h-5 w-5 rounded-full p-0 flex items-center justify-center text-xs"
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </Badge>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80 max-h-96 overflow-y-auto">
              <DropdownMenuLabel>
                <div className="flex items-center justify-between">
                  <span>Notificações</span>
                  <div className="flex items-center gap-2">
                    {unreadCount > 0 && (
                      <>
                        <Badge variant="secondary" className="text-xs">
                          {unreadCount} não lidas
                        </Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-xs"
                          onClick={markAllNotificationsAsRead}
                          disabled={markAllNotificationsAsReadMutation.isPending}
                          data-testid="mark-all-read"
                        >
                          Marcar todas
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {Array.isArray(notifications) && notifications.length > 0 ? (
                notifications.slice(0, 5).map((notification: any) => (
                  <DropdownMenuItem
                    key={notification.id}
                    className="cursor-pointer p-3 flex flex-col items-start space-y-1"
                    onClick={() => markNotificationAsRead(notification.id)}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-sm font-medium">{notification.title}</span>
                      {!notification.isRead && (
                        <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {notification.message}
                    </p>
                  </DropdownMenuItem>
                ))
              ) : (
                <div className="p-4 text-center text-muted-foreground">
                  <BellRing className="mx-auto mb-2 opacity-50" size={32} />
                  <p className="text-sm">Nenhuma notificação</p>
                </div>
              )}
              {Array.isArray(notifications) && notifications.length > 5 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigateToPage("/notificacoes")}>
                    <Eye size={16} className="mr-2" />
                    Ver todas as notificações
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Botão de sair apenas com ícone */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="relative h-9 w-9 rounded-full text-purple-200/80 hover:bg-rose-500/20 hover:text-rose-300"
                onClick={() => {
                  logoutMutation.mutate(undefined, {
                    onSuccess: () => {
                      setLocation("/auth");
                    }
                  });
                }}
                data-testid="header-logout-button"
              >
                <LogOut size={18} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              <p>Sair</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </header>

      {/* ÁREA INFERIOR: Sidebar e Conteúdo (com pt-16 para não encavalar com o header) */}
      <div className="flex flex-1 pt-16 overflow-hidden relative">
      <Sidebar collapsible="icon" variant="sidebar" className="!top-16 !h-[calc(100svh-4rem)] border-r border-purple-300/15 bg-[#120724]/85 backdrop-blur-xl shadow-xl">
        {/* Usamos className="hidden" no SidebarHeader para esconder a antiga logo */}
        <SidebarHeader className="hidden" />

        <SidebarContent>
          <SidebarGroup>

            <SidebarGroupContent>
              <SidebarMenu>
                {navigationItems.map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <SidebarMenuButton
                          onClick={() => navigateToPage(item.url)}
                          isActive={item.isActive}
                          className="group h-12 rounded-xl text-purple-100/80 hover:bg-purple-500/15 hover:text-[#e5c158] data-[active=true]:bg-gradient-to-r data-[active=true]:from-[#d4af37]/20 data-[active=true]:to-purple-500/15 data-[active=true]:text-[#e5c158] data-[active=true]:border data-[active=true]:border-[#d4af37]/30 transition-all data-[collapsible=icon]:justify-center"
                          data-testid={`nav-${item.title.toLowerCase()}`}
                        >
                          <item.icon size={24} className="shrink-0 transition-transform group-hover:scale-110" />
                          <span className="group-data-[collapsible=icon]:sr-only transition-opacity text-sm font-semibold">{item.title}</span>
                        </SidebarMenuButton>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="group-data-[collapsible=icon]:block hidden">
                        <p>{item.title}</p>
                      </TooltipContent>
                    </Tooltip>
                  </SidebarMenuItem>
                ))}

                {/* Notificações com badge */}
                <SidebarMenuItem>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <SidebarMenuButton
                        onClick={() => navigateToPage("/notificacoes")}
                        isActive={location === "/notificacoes"}
                        className="group h-12 rounded-xl text-purple-100/80 hover:bg-purple-500/15 hover:text-[#e5c158] data-[active=true]:bg-gradient-to-r data-[active=true]:from-[#d4af37]/20 data-[active=true]:to-purple-500/15 data-[active=true]:text-[#e5c158] data-[active=true]:border data-[active=true]:border-[#d4af37]/30 transition-all data-[collapsible=icon]:justify-center relative"
                        data-testid="nav-notifications"
                      >
                        <BellRing size={24} className="shrink-0 transition-transform group-hover:scale-110" />
                        <span className="group-data-[collapsible=icon]:sr-only transition-opacity text-sm font-semibold">Notificações</span>
                        {unreadCount > 0 && (
                          <SidebarMenuBadge className="group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-top-1 group-data-[collapsible=icon]:-right-1 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:w-4 group-data-[collapsible=icon]:text-xs">
                            {unreadCount > 9 ? "9+" : unreadCount}
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuButton>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="group-data-[collapsible=icon]:block hidden">
                      <p>Notificações {unreadCount > 0 ? `(${unreadCount})` : ""}</p>
                    </TooltipContent>
                  </Tooltip>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                size="lg"
                className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              >
                <Avatar className="h-9 w-9 rounded-lg group-data-[collapsible=icon]:h-9 group-data-[collapsible=icon]:w-9">
                  <AvatarFallback className="rounded-lg bg-primary text-primary-foreground font-semibold group-data-[collapsible=icon]:text-[10px]">
                    {user?.firstName?.charAt(0).toUpperCase() || user?.email?.charAt(0).toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-semibold">{user?.firstName || "Usuário"}</span>
                  <span className="truncate text-xs">{user?.email || ""}</span>
                </div>
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              className="w-56 rounded-lg"
              align="start"
            >
              <DropdownMenuLabel className="font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <Avatar className="h-8 w-8 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-primary text-primary-foreground font-semibold">
                      {user?.firstName?.charAt(0).toUpperCase() || user?.email?.charAt(0).toUpperCase() || "U"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 leading-tight">
                    <span className="truncate font-semibold">{user?.firstName || "Usuário"}</span>
                    <span className="truncate text-xs">{user?.email || ""}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigateToPage("/perfil")} data-testid="edit-profile">
                <UserPen size={16} className="mr-2" />
                Editar Perfil
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigateToPage("/configuracoes")} data-testid="settings-menu">
                <Settings size={16} className="mr-2" />
                Configurações
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  logoutMutation.mutate(undefined, {
                    onSuccess: () => {
                      setLocation("/auth");
                    }
                  });
                }}
                className="text-red-600 focus:text-red-600"
                data-testid="logout-button"
              >
                <LogOut size={16} className="mr-2" />
                Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
      </Sidebar>

      {/* Botão circular de recolher a sidebar - fixo sobre a divisão da sidebar em si */}
      <SidebarCollapseButton />

      <SidebarInset className="flex-1 overflow-hidden mt-0 pt-0 relative bg-gradient-to-br from-[#0b0518] via-[#170a2e] to-[#0c1226] transition-colors duration-300">
        {/* Halos sutis roxo e dourado + cifrões translúcidos subindo no fundo */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden select-none z-0" aria-hidden="true">
          <div className="absolute -top-24 right-1/4 w-[28rem] h-[28rem] rounded-full bg-purple-600/15 blur-3xl" />
          <div className="absolute bottom-0 left-1/3 w-[24rem] h-[24rem] rounded-full bg-[#d4af37]/10 blur-3xl" />
          {APP_FLOATING_DOLLARS.map((item, idx) => (
            <span
              key={idx}
              className={`animate-float-dollar absolute top-0 font-bold tracking-tight ${item.size} ${
                item.gold ? "text-[#e5c158]" : "text-purple-200"
              }`}
              style={{
                fontFamily: "'Space Grotesk', sans-serif",
                left: item.left,
                animationDelay: item.delay,
                ["--dollar-duration" as any]: item.duration,
                ["--dollar-opacity" as any]: item.opacity,
                ["--dollar-sway" as any]: item.sway,
              }}
            >
              $
            </span>
          ))}
        </div>
        <main className="flex-1 overflow-auto relative z-10">
          {children}
        </main>
      </SidebarInset>
      </div>
    </div>
  );
}

// Componente principal que envolve tudo no SidebarProvider
export default function MainLayout({ children }: MainLayoutProps) {
  // Controla explicitamente o estado da sidebar para evitar abertura automática durante navegação
  const [sidebarOpen, setSidebarOpen] = React.useState(() => {
    // Verifica se há preferência salva nos cookies
    if (typeof document !== 'undefined') {
      const cookieValue = document.cookie
        .split('; ')
        .find(row => row.startsWith('sidebar_state='))
        ?.split('=')[1];
      return cookieValue === 'true';
    }
    return true; // Padrão aberto se não há cookie
  });

  // Função para controlar a sidebar que preserva o estado durante navegação
  const handleSidebarChange = React.useCallback((open: boolean) => {
    setSidebarOpen(open);
    // Salva no cookie
    document.cookie = `sidebar_state=${open}; path=/; max-age=${60 * 60 * 24 * 7}`;
  }, []);

  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={handleSidebarChange}
    >
      <MainLayoutContent>{children}</MainLayoutContent>
    </SidebarProvider>
  );
}