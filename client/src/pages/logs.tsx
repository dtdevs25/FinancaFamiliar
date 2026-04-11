import { useState, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  FileText,
  Search,
  Filter,
  Clock,
  User,
  Database,
  X,
  ScrollText
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

type ActivityLog = {
  id: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  message: string;
  metadata: string | null;
  createdAt: string;
};

const actionColors = {
  create: "bg-green-50 text-green-700 border-green-200 dark:bg-green-900/20 dark:text-green-400",
  update: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400",
  delete: "bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-400",
  payment: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/20 dark:text-purple-400",
} as const;

const entityTypeColors = {
  bill: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-900/20 dark:text-orange-400",
  income: "bg-green-50 text-green-700 border-green-200 dark:bg-green-900/20 dark:text-green-400",
  category: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/20 dark:text-indigo-400",
  goal: "bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-900/20 dark:text-yellow-400",
  calendar: "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-900/20 dark:text-cyan-400",
} as const;

export default function LogsPage() {
  const [searchText, setSearchText] = useState("");
  const [filterAction, setFilterAction] = useState<string>("all");
  const [filterEntity, setFilterEntity] = useState<string>("all");
  const [showFilters, setShowFilters] = useState(false);
  const [limit, setLimit] = useState(50);

  const { user } = useAuth();

  const { data: logs = [], isLoading } = useQuery<ActivityLog[]>({
    queryKey: [`/api/logs?limit=${limit}`],
    enabled: !!user,
  });

  // Filtrar logs
  const filteredLogs = useMemo(() => {
    let filtered = logs;

    // Filtro por texto
    if (searchText) {
      filtered = filtered.filter(log =>
        log.message.toLowerCase().includes(searchText.toLowerCase()) ||
        log.action.toLowerCase().includes(searchText.toLowerCase()) ||
        log.entityType.toLowerCase().includes(searchText.toLowerCase())
      );
    }

    // Filtro por ação
    if (filterAction !== "all") {
      filtered = filtered.filter(log => log.action === filterAction);
    }

    // Filtro por tipo de entidade
    if (filterEntity !== "all") {
      filtered = filtered.filter(log => log.entityType === filterEntity);
    }

    return filtered;
  }, [logs, searchText, filterAction, filterEntity]);

  const clearAllFilters = () => {
    setSearchText("");
    setFilterAction("all");
    setFilterEntity("all");
  };

  const formatLogTime = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return format(date, "dd/MM/yyyy 'às' HH:mm:ss", { locale: ptBR });
    } catch {
      return dateString;
    }
  };

  const getActionIcon = (action: string) => {
    switch (action) {
      case 'create':
        return <Database className="w-4 h-4" />;
      case 'update':
        return <FileText className="w-4 h-4" />;
      case 'delete':
        return <X className="w-4 h-4" />;
      case 'payment':
        return <Clock className="w-4 h-4" />;
      default:
        return <ScrollText className="w-4 h-4" />;
    }
  };

  return (
    <div className="pb-safe">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6 pt-10 lg:pt-0">
          <div className="space-y-1">
            <h1 className="text-3xl font-black text-foreground tracking-tight flex items-center gap-3">
                <ScrollText className="w-8 h-8 text-[#0a2342] dark:text-white" strokeWidth={2.5} />
                Logs do Sistema
            </h1>
            <p className="text-sm text-muted-foreground font-medium">
                Acompanhe todas as atividades e mudanças no sistema
            </p>
          </div>

          <div className="flex items-center gap-3 w-full lg:w-auto">
            <Button
              variant={showFilters ? "default" : "outline"}
              size="sm"
              onClick={() => setShowFilters(!showFilters)}
              className={`h-10 px-4 rounded-full font-black text-[10px] uppercase tracking-widest transition-all ${
                showFilters 
                ? 'bg-[#0a2342] text-white' 
                : 'glass border-white/40 text-muted-foreground'
              }`}
              data-testid="button-toggle-filters"
            >
              <Filter size={16} className="mr-2" />
              Filtros
            </Button>

            <Select value={limit.toString()} onValueChange={(value) => setLimit(Number(value))}>
              <SelectTrigger className="h-10 w-32 glass rounded-full border-white/40 font-black text-[11px] uppercase tracking-wider justify-between">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-2xl border-none shadow-2xl glass font-black text-[11px] uppercase tracking-tight">
                <SelectItem value="25">25 itens</SelectItem>
                <SelectItem value="50">50 itens</SelectItem>
                <SelectItem value="100">100 itens</SelectItem>
                <SelectItem value="200">200 itens</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

          {/* Filtros expansíveis */}
          {showFilters && (
            <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden mb-8 animate-in fade-in slide-in-from-top-4 duration-300">
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-[#0a2342]/10 rounded-2xl text-[#0a2342] dark:text-white border border-[#0a2342]/20">
                    <Filter className="w-6 h-6" strokeWidth={2.5} />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-[#0a2342] dark:text-white uppercase tracking-tight">Filtros de Log</h3>
                    <p className="text-[10px] text-muted-foreground font-black uppercase tracking-widest opacity-70">Busca refinada de eventos</p>
                  </div>
                </div>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
                  {/* Busca por texto */}
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-[#0a2342] dark:text-white/70">Buscar:</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Buscar nos logs..."
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        className="pl-10 h-10 rounded-full glass border-white/40 text-xs font-bold"
                        data-testid="input-search"
                      />
                    </div>
                  </div>

                  {/* Filtro por ação */}
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-[#0a2342] dark:text-white/70">Ação:</label>
                    <Select value={filterAction} onValueChange={setFilterAction}>
                      <SelectTrigger className="h-10 rounded-full glass border-white/40 text-xs font-bold uppercase tracking-wider">
                        <SelectValue placeholder="Todas" />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                        <SelectItem value="all" className="font-bold text-xs uppercase">Todas as ações</SelectItem>
                        <SelectItem value="create" className="font-bold text-xs uppercase">Criação</SelectItem>
                        <SelectItem value="update" className="font-bold text-xs uppercase">Atualização</SelectItem>
                        <SelectItem value="delete" className="font-bold text-xs uppercase">Exclusão</SelectItem>
                        <SelectItem value="payment" className="font-bold text-xs uppercase">Pagamento</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Filtro por tipo de entidade */}
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-[#0a2342] dark:text-white/70">Tipo:</label>
                    <Select value={filterEntity} onValueChange={setFilterEntity}>
                      <SelectTrigger className="h-10 rounded-full glass border-white/40 text-xs font-bold uppercase tracking-wider">
                        <SelectValue placeholder="Todos" />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                        <SelectItem value="all" className="font-bold text-xs uppercase">Todos os tipos</SelectItem>
                        <SelectItem value="bill" className="font-bold text-xs uppercase">Contas</SelectItem>
                        <SelectItem value="income" className="font-bold text-xs uppercase">Receitas</SelectItem>
                        <SelectItem value="category" className="font-bold text-xs uppercase">Categorias</SelectItem>
                        <SelectItem value="goal" className="font-bold text-xs uppercase">Metas</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Resumo dos filtros */}
                <div className="flex items-center justify-between pt-6 border-t border-white/20">
                  <Badge className="bg-[#0a2342] text-white font-black text-[9px] uppercase tracking-tighter px-3 py-1 rounded-full">
                    {filteredLogs.length} registros encontrados
                  </Badge>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearAllFilters}
                    className="h-8 rounded-full text-[10px] font-black uppercase tracking-widest text-muted-foreground hover:bg-[#0a2342] hover:text-white transition-all"
                    data-testid="button-clear-filters"
                  >
                    Limpar Filtros
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Lista de Logs */}
        <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden">
          <div className="bg-gradient-to-r from-[#0a2342]/10 to-[#1a3a5f]/10 dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-white/40 rounded-2xl text-[#0a2342] dark:text-white border border-white/40">
                  <ScrollText className="w-6 h-6" strokeWidth={2.5} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#0a2342] dark:text-white uppercase tracking-tight">Atividades</h3>
                  <p className="text-[10px] text-muted-foreground font-black uppercase tracking-widest opacity-70">Monitoramento em tempo real</p>
                </div>
              </div>
              <Badge className="bg-[#0a2342] text-white font-black text-[9px] uppercase tracking-tighter px-3 py-1 rounded-full">
                {filteredLogs.length} registros
              </Badge>
            </div>
          </div>
          <div className="p-0">
            <div className="max-h-96 overflow-y-auto">
              {/* Cabeçalho da tabela */}
              <div className="grid grid-cols-12 gap-2 p-3 bg-muted/30 text-xs font-medium text-muted-foreground border-b sticky top-0">
                <div className="col-span-3">Data/Hora</div>
                <div className="col-span-2">Ação</div>
                <div className="col-span-2">Tipo</div>
                <div className="col-span-5">Descrição</div>
              </div>

              {/* Lista de logs */}
              <div className="divide-y">
                {isLoading ? (
                  <div className="p-8 text-center text-muted-foreground">
                    <Clock className="w-8 h-8 mx-auto mb-2 animate-pulse" />
                    <p>Carregando logs...</p>
                  </div>
                ) : filteredLogs.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground">
                    <ScrollText className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                    <p>Nenhum log encontrado</p>
                    {(searchText || filterAction !== "all" || filterEntity !== "all") && (
                      <Button
                        variant="link"
                        size="sm"
                        onClick={clearAllFilters}
                        className="text-xs mt-2"
                      >
                        Limpar filtros para ver todos os logs
                      </Button>
                    )}
                  </div>
                ) : (
                  filteredLogs.map((log, index) => (
                    <div
                      key={log.id}
                      className={`grid grid-cols-12 gap-2 p-3 hover:bg-muted/50 transition-colors text-sm ${index % 2 === 0 ? 'bg-background' : 'bg-muted/20'
                        }`}
                      data-testid={`log-row-${log.id}`}
                    >
                      <div className="col-span-3 font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <Clock className="w-3 h-3 text-muted-foreground" />
                          <span className="text-xs">{formatLogTime(log.createdAt)}</span>
                        </div>
                      </div>

                      <div className="col-span-2">
                        <Badge variant="outline" className={`text-xs ${actionColors[log.action as keyof typeof actionColors] || 'bg-gray-50 text-gray-700 border-gray-200'}`}>
                          <div className="flex items-center gap-1">
                            {getActionIcon(log.action)}
                            <span className="capitalize">{log.action}</span>
                          </div>
                        </Badge>
                      </div>

                      <div className="col-span-2">
                        <Badge variant="outline" className={`text-xs ${entityTypeColors[log.entityType as keyof typeof entityTypeColors] || 'bg-gray-50 text-gray-700 border-gray-200'}`}>
                          {log.entityType === 'bill' ? 'Conta' :
                            log.entityType === 'income' ? 'Receita' :
                              log.entityType === 'category' ? 'Categoria' :
                                log.entityType === 'goal' ? 'Meta' :
                                  log.entityType === 'calendar' ? 'Calendário' :
                                    log.entityType}
                        </Badge>
                      </div>

                      <div className="col-span-5">
                        <p className="text-sm text-foreground">{log.message}</p>
                        {log.metadata && (
                          <div className="text-xs text-muted-foreground mt-1">
                            {(() => {
                              try {
                                const parsed = JSON.parse(log.metadata);
                                return (
                                  <div className="space-y-1">
                                    {Object.entries(parsed).map(([key, value]) => (
                                      <div key={key} className="flex items-center gap-2">
                                        <span className="font-medium capitalize">{key}:</span>
                                        <span>{String(value)}</span>
                                      </div>
                                    ))}
                                  </div>
                                );
                              } catch {
                                return <span className="truncate">{log.metadata}</span>;
                              }
                            })()}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}