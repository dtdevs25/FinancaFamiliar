import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useUserId } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
// import { Calendar } from "@/components/ui/calendar"; // Removing unused/problematic import
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Clock,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Filter,
  Search,
  X,
  CreditCard
} from "lucide-react";
// Utility for safe date handling to prevent crashes and timezone shifts
const safeDate = (date: any): Date | null => {
  if (!date) return null;

  // Handle ISO Strings manually to preserve the "Calendar Day" regardless of Timezone
  if (typeof date === 'string') {
    // Check for "YYYY-MM-DD" or "YYYY-MM-DDT..."
    // Specifically catch "YYYY-MM-DD" which browsers parse as UTC midnight -> shifts to prev day
    if (date.match(/^\d{4}-\d{2}-\d{2}$/) || date.includes('T')) {
      const datePart = date.includes('T') ? date.split('T')[0] : date;
      const parts = datePart.split('-');
      if (parts.length === 3) {
        const [y, m, d] = parts.map(Number);
        // Create date in Local Time using the parts
        return new Date(y, m - 1, d, 12, 0, 0); // Noon to be safe
      }
    }
  }

  const d = new Date(date);
  if (isNaN(d.getTime())) return null;
  return d;
};

const isSafeSameDay = (dateLeft: any, dateRight: any): boolean => {
  const d1 = safeDate(dateLeft);
  const d2 = safeDate(dateRight);
  if (!d1 || !d2) return false;
  return isSameDay(d1, d2);
};

import { format, addWeeks, subWeeks, addMonths, subMonths, startOfWeek, endOfWeek, eachDayOfInterval, isSameDay, isToday, isSameMonth, startOfMonth, endOfMonth, isValid } from "date-fns";
import { ptBR } from "date-fns/locale";

interface CalendarEvent {
  id: string;
  title: string;
  amount: number;
  type: 'bill' | 'income';
  dueDate: Date;
  category?: any;
  isPaid?: boolean;
}

export default function CalendarioPage() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(new Date());
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [showFilters, setShowFilters] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'bills' | 'income'>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [searchText, setSearchText] = useState('');

  const userId = useUserId();

  const { data: bills = [] } = useQuery<any[]>({
    queryKey: ["/api/bills"],
    enabled: !!userId,
  });

  const { data: incomes = [] } = useQuery<any[]>({
    queryKey: ["/api/incomes"],
    enabled: !!userId,
  });

  const { data: categories = [] } = useQuery<any[]>({
    queryKey: ["/api/categories"],
    enabled: !!userId,
  });

  // Gerar eventos do calendário baseado na data/período sendo visualizado
  const generateCalendarEvents = (): CalendarEvent[] => {
    const events: CalendarEvent[] = [];

    // Calcular range de datas para incluir eventos
    let rangeStart: Date, rangeEnd: Date;
    if (viewMode === 'week') {
      rangeStart = startOfWeek(currentDate, { weekStartsOn: 0 });
      rangeEnd = endOfWeek(currentDate, { weekStartsOn: 0 });
    } else {
      rangeStart = startOfMonth(currentDate);
      rangeEnd = endOfMonth(currentDate);
    }

    // Adicionar contas
    if (Array.isArray(bills)) {
      bills.forEach((bill: any) => {
        if (!bill) return;

        // Contas Recorrentes
        if (bill.isRecurring && bill.dueDay) {
          const startMonth = rangeStart.getMonth();
          const startYear = rangeStart.getFullYear();
          const endMonth = rangeEnd.getMonth();
          const endYear = rangeEnd.getFullYear();

          const monthsToCheck = [];
          if (startYear === endYear && startMonth === endMonth) {
            monthsToCheck.push({ month: startMonth, year: startYear });
          } else {
            monthsToCheck.push({ month: startMonth, year: startYear });
            monthsToCheck.push({ month: endMonth, year: endYear });
          }

          monthsToCheck.forEach(({ month, year }) => {
            // Verificar se o dia é valido para o mês (ex: 31 de fev)
            const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
            if (bill.dueDay > lastDayOfMonth) return;

            const dueDate = new Date(year, month, bill.dueDay);

            // Safety check for Invalid Date
            if (isNaN(dueDate.getTime())) return;

            if (dueDate >= rangeStart && dueDate <= rangeEnd) {
              events.push({
                id: `${bill.id}-${month}-${year}`,
                title: bill.name || 'Conta sem nome',
                amount: parseFloat(bill.amount) || 0,
                type: 'bill',
                dueDate,
                category: Array.isArray(categories) ? categories.find((cat: any) => cat.id === bill.categoryId) : undefined,
                isPaid: !!bill.isPaid
              });
            }
          });
        }
        // Contas Únicas
        else if (!bill.isRecurring && bill.dueDate) {
          const dueDate = safeDate(bill.dueDate);
          if (dueDate) {
            // Adjust timezone only if we are sure it's a YYYY-MM-DD string
            if (typeof bill.dueDate === 'string' && bill.dueDate.length === 10) {
              dueDate.setHours(12, 0, 0, 0);
            }

            if (dueDate >= rangeStart && dueDate <= rangeEnd) {
              events.push({
                id: `${bill.id}-oneoff`,
                title: bill.name || 'Conta sem nome',
                amount: parseFloat(bill.amount) || 0,
                type: 'bill',
                dueDate,
                category: Array.isArray(categories) ? categories.find((cat: any) => cat.id === bill.categoryId) : undefined,
                isPaid: !!bill.isPaid
              });
            }
          }
        }
      });
    }

    // Adicionar receitas
    if (Array.isArray(incomes)) {
      incomes.forEach((income: any) => {
        if (!income) return;

        // Receitas Recorrentes
        if (income.isRecurring && income.receiptDay) {
          const startMonth = rangeStart.getMonth();
          const startYear = rangeStart.getFullYear();
          const endMonth = rangeEnd.getMonth();
          const endYear = rangeEnd.getFullYear();

          const monthsToCheck = [];
          if (startYear === endYear && startMonth === endMonth) {
            monthsToCheck.push({ month: startMonth, year: startYear });
          } else {
            monthsToCheck.push({ month: startMonth, year: startYear });
            monthsToCheck.push({ month: endMonth, year: endYear });
          }

          monthsToCheck.forEach(({ month, year }) => {
            const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
            if (income.receiptDay > lastDayOfMonth) return;

            const receiptDate = new Date(year, month, income.receiptDay);

            if (isNaN(receiptDate.getTime())) return;

            if (receiptDate >= rangeStart && receiptDate <= rangeEnd) {
              events.push({
                id: `${income.id}-${month}-${year}`,
                title: income.description || 'Receita sem descrição',
                amount: parseFloat(income.amount) || 0,
                type: 'income',
                dueDate: receiptDate
              });
            }
          });
        }
        // Receitas Únicas
        else if (!income.isRecurring && income.date) {
          const incomeDate = safeDate(income.date);
          if (incomeDate) {
            if (typeof income.date === 'string' && income.date.length === 10) {
              incomeDate.setHours(12, 0, 0, 0);
            }

            if (incomeDate >= rangeStart && incomeDate <= rangeEnd) {
              events.push({
                id: `${income.id}-oneoff`,
                title: income.description || 'Receita sem descrição',
                amount: parseFloat(income.amount) || 0,
                type: 'income',
                dueDate: incomeDate
              });
            }
          }
        }
      });
    }

    // Safe sort function
    return events.sort((a, b) => {
      const timeA = a.dueDate instanceof Date && !isNaN(a.dueDate.getTime()) ? a.dueDate.getTime() : 0;
      const timeB = b.dueDate instanceof Date && !isNaN(b.dueDate.getTime()) ? b.dueDate.getTime() : 0;
      return timeA - timeB;
    });
  };


  const calendarEvents = useMemo(() => {
    try {
      return generateCalendarEvents();
    } catch (e) {
      console.error("Error generating calendar events:", e);
      return [];
    }
  }, [bills, incomes, categories, currentDate, viewMode]);

  // Funções de navegação
  const navigatePrevious = () => {
    if (viewMode === 'month') {
      setCurrentDate(subMonths(currentDate, 1));
    } else if (viewMode === 'week') {
      setCurrentDate(subWeeks(currentDate, 1));
    }
  };

  const navigateNext = () => {
    if (viewMode === 'month') {
      setCurrentDate(addMonths(currentDate, 1));
    } else if (viewMode === 'week') {
      setCurrentDate(addWeeks(currentDate, 1));
    }
  };

  const navigateToday = () => {
    setCurrentDate(new Date());
    setSelectedDate(new Date());
  };

  // Cálculos de data baseados no modo de visualização
  const { displayRange, displayTitle } = useMemo(() => {
    if (viewMode === 'month') {
      const monthStart = startOfMonth(currentDate);
      const monthEnd = endOfMonth(currentDate);
      return {
        displayRange: { start: monthStart, end: monthEnd },
        displayTitle: format(currentDate, 'MMMM yyyy', { locale: ptBR })
      };
    } else if (viewMode === 'week') {
      const weekStart = startOfWeek(currentDate, { weekStartsOn: 0 });
      const weekEnd = endOfWeek(currentDate, { weekStartsOn: 0 });
      return {
        displayRange: { start: weekStart, end: weekEnd },
        displayTitle: `${format(weekStart, 'dd/MM', { locale: ptBR })} - ${format(weekEnd, 'dd/MM/yyyy', { locale: ptBR })}`
      };
    }
    return {
      displayRange: { start: currentDate, end: currentDate },
      displayTitle: format(currentDate, 'dd MMMM yyyy', { locale: ptBR })
    };
  }, [currentDate, viewMode]);

  // Filtrar eventos por tipo, categoria, status e texto
  const filteredEvents = useMemo(() => {
    let events = calendarEvents;

    // Filtro por tipo
    if (filterType !== 'all') {
      events = events.filter(event => event.type === (filterType === 'bills' ? 'bill' : 'income'));
    }

    // Filtro por categoria
    if (filterCategory !== 'all') {
      events = events.filter(event => event.category?.id === filterCategory);
    }

    // Filtro por status (apenas para contas)
    if (filterStatus !== 'all') {
      events = events.filter(event => {
        if (event.type === 'income') return true; // Receitas sempre aparecem
        return filterStatus === 'paid' ? event.isPaid : !event.isPaid;
      });
    }

    // Filtro por texto
    if (searchText) {
      events = events.filter(event =>
        event.title.toLowerCase().includes(searchText.toLowerCase())
      );
    }

    return events;
  }, [calendarEvents, filterType, filterCategory, filterStatus, searchText]);

  // Funções auxiliares para o calendário
  const getEventsForDate = (date: Date) => {
    if (!filteredEvents || !Array.isArray(filteredEvents)) return [];
    return filteredEvents.filter(event => isSafeSameDay(event.dueDate, date));
  };

  const hasEvents = (date: Date) => {
    return getEventsForDate(date).length > 0;
  };

  const getUpcomingEvents = () => {
    const startDate = displayRange.start;
    const endDate = displayRange.end;
    const nextWeek = new Date(endDate);
    nextWeek.setDate(endDate.getDate() + 7);

    return filteredEvents
      .filter(event => event.dueDate >= startDate && event.dueDate <= nextWeek)
      .slice(0, 5);
  };

  const getEventColor = (event: CalendarEvent) => {
    try {
      if (event.type === 'income') return 'bg-blue-500';

      if (event.type === 'bill') {
        if (event.isPaid) return 'bg-green-500';

        // Safety check for date
        if (!event.dueDate || !(event.dueDate instanceof Date) || isNaN(event.dueDate.getTime())) {
          return 'bg-gray-500';
        }

        const now = new Date();
        now.setHours(0, 0, 0, 0);

        const due = new Date(event.dueDate);
        due.setHours(0, 0, 0, 0);

        return due < now ? 'bg-red-500' : 'bg-orange-500';
      }
      return 'bg-gray-500';
    } catch (e) {
      return 'bg-gray-500';
    }
  };

  const handleEventClick = (event: CalendarEvent) => {
    setSelectedEvent(event);
    setIsModalOpen(true);
  };


  return (
    <div className="pb-safe">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-6">
            <div className="mb-4 lg:mb-0">
              <h1 className="text-3xl font-bold text-foreground mb-2 flex items-center gap-3">
                <CalendarIcon className="w-8 h-8 text-primary" />
                Calendário Financeiro
              </h1>
              <p className="text-muted-foreground">
                Visualize e gerencie seus compromissos financeiros
              </p>
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              {/* Botões de filtro */}
              <Button
                variant={showFilters ? "default" : "outline"}
                size="sm"
                onClick={() => setShowFilters(!showFilters)}
                className="flex items-center gap-2"
                data-testid="button-toggle-filters"
              >
                <Filter size={16} />
                Filtros
              </Button>


              {/* View mode tabs */}
              <Tabs value={viewMode} onValueChange={(value: any) => setViewMode(value)} className="bg-background rounded-lg shadow-sm border">
                <TabsList className="grid grid-cols-2">
                  <TabsTrigger value="month" className="text-sm">Mês</TabsTrigger>
                  <TabsTrigger value="week" className="text-sm">Semana</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>

          {/* Filtros expansíveis */}
          {showFilters && (
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden mb-6">
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 dark:bg-blue-900/20 rounded-lg">
                    <Filter className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Filtros Avançados</h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">Configure os filtros para personalizar a visualização</p>
                  </div>
                </div>
              </div>
              <div className="p-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                  {/* Busca por texto */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Buscar:</label>
                    <div className="relative">
                      <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Nome da conta..."
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        className="pl-8"
                        data-testid="input-search"
                      />
                      {searchText && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="absolute right-1 top-1 h-6 w-6 p-0"
                          onClick={() => setSearchText('')}
                          data-testid="button-clear-search"
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Filtro por tipo */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Tipo:</label>
                    <Tabs value={filterType} onValueChange={(value: any) => setFilterType(value)}>
                      <TabsList className="grid w-full grid-cols-3">
                        <TabsTrigger value="all" className="text-xs">Todos</TabsTrigger>
                        <TabsTrigger value="bills" className="text-xs">Contas</TabsTrigger>
                        <TabsTrigger value="income" className="text-xs">Receitas</TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>

                  {/* Filtro por categoria */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Categoria:</label>
                    <Select value={filterCategory} onValueChange={setFilterCategory}>
                      <SelectTrigger data-testid="select-category">
                        <SelectValue placeholder="Todas" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas as categorias</SelectItem>
                        {categories.map((category: any) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Filtro por status */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Status:</label>
                    <Select value={filterStatus} onValueChange={(value: 'all' | 'paid' | 'unpaid') => setFilterStatus(value)}>
                      <SelectTrigger data-testid="select-status">
                        <SelectValue placeholder="Todos" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos</SelectItem>
                        <SelectItem value="paid">Pago</SelectItem>
                        <SelectItem value="unpaid">Pendente</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Resumo dos filtros e botão limpar */}
                <div className="flex items-center justify-between pt-4 border-t">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                    <Badge variant="outline" className="bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400">
                      {filteredEvents.filter(e => e.type === 'income').length} Receitas
                    </Badge>
                    <Badge variant="outline" className="bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400">
                      {filteredEvents.filter(e => e.type === 'bill').length} Contas
                    </Badge>
                    <Badge variant="outline" className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400">
                      {filteredEvents.length} Total
                    </Badge>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setFilterType('all');
                      setFilterCategory('all');
                      setFilterStatus('all');
                      setSearchText('');
                    }}
                    className="text-xs"
                    data-testid="button-clear-filters"
                  >
                    Limpar Filtros
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Navegação de datas */}
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden mb-6">
            <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-green-100 dark:bg-green-900/20 rounded-lg">
                  <CalendarIcon className="w-5 h-5 text-green-600 dark:text-green-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Navegação do Calendário</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Navegue entre os períodos e veja resumos financeiros</p>
                </div>
              </div>
            </div>
            <div className="p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={navigatePrevious}
                    data-testid="button-navigate-previous"
                  >
                    <ChevronLeft size={16} />
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={navigateToday}
                    data-testid="button-navigate-today"
                  >
                    Hoje
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={navigateNext}
                    data-testid="button-navigate-next"
                  >
                    <ChevronRight size={16} />
                  </Button>
                </div>

                <h2 className="text-2xl font-bold text-foreground capitalize">
                  {displayTitle}
                </h2>

                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <TrendingUp className="w-4 h-4 text-green-600" />
                    <span>R$ {filteredEvents.filter(e => e.type === 'income').reduce((sum, e) => sum + e.amount, 0).toFixed(2)}</span>
                  </div>
                  <div className="w-px h-4 bg-gray-300 dark:bg-gray-600" />
                  <div className="flex items-center gap-1">
                    <TrendingDown className="w-4 h-4 text-red-600" />
                    <span>R$ {filteredEvents.filter(e => e.type === 'bill').reduce((sum, e) => sum + e.amount, 0).toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Calendário Principal */}
          <div className="lg:col-span-2">
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-indigo-100 dark:bg-indigo-900/20 rounded-lg">
                    <CalendarIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{displayTitle}</h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">Clique em uma data para ver os eventos do dia</p>
                  </div>
                </div>
              </div>
              <div className="p-6">
                {/* Calendário customizado para ocupar toda largura */}
                <div className="w-full">
                  {/* Cabeçalhos dos dias da semana */}
                  <div className="grid grid-cols-7 gap-2 text-center text-sm mb-4">
                    {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day) => (
                      <div key={day} className="p-3 font-semibold text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 rounded-lg">
                        {day}
                      </div>
                    ))}
                  </div>

                  {/* Grid do calendário */}
                  <div className="grid grid-cols-7 gap-2 text-sm">
                    {(() => {
                      const year = currentDate.getFullYear();
                      const month = currentDate.getMonth();
                      const today = new Date();
                      const daysInMonth = new Date(year, month + 1, 0).getDate();
                      const firstDayOfMonth = new Date(year, month, 1).getDay();
                      const days = [];

                      // Dias do mês anterior (espaços vazios)
                      for (let i = 0; i < firstDayOfMonth; i++) {
                        const prevMonthDate = new Date(year, month, 0).getDate() - firstDayOfMonth + i + 1;
                        days.push(
                          <div key={`prev-${i}`} className="p-3 text-gray-400 dark:text-gray-600 bg-gray-50/50 dark:bg-gray-800/50 rounded-lg min-h-[60px]">
                            <span className="text-sm">{prevMonthDate}</span>
                          </div>
                        );
                      }

                      // Dias do mês atual
                      for (let day = 1; day <= daysInMonth; day++) {
                        const date = new Date(year, month, day);
                        // Safe filter
                        const eventsForDay = filteredEvents.filter(event =>
                          event.dueDate &&
                          isValid(event.dueDate) &&
                          event.dueDate.getDate() === day &&
                          event.dueDate.getMonth() === month &&
                          event.dueDate.getFullYear() === year
                        );
                        const isToday = date.toDateString() === today.toDateString();
                        const isSelected = selectedDate && date.toDateString() === selectedDate.toDateString();

                        days.push(
                          <div
                            key={day}
                            onClick={() => setSelectedDate(date)}
                            className={`p-3 relative min-h-[60px] rounded-lg transition-all duration-200 cursor-pointer border ${isSelected
                              ? 'bg-blue-100 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700'
                              : eventsForDay.length > 0
                                ? 'hover:bg-blue-50 dark:hover:bg-blue-900/20 border-gray-200 dark:border-gray-700'
                                : 'hover:bg-gray-100 dark:hover:bg-gray-700/50 border-gray-200 dark:border-gray-700'
                              } ${isToday
                                ? 'bg-gradient-to-br from-indigo-100 to-purple-100 dark:from-indigo-900/30 dark:to-purple-900/30 text-indigo-800 dark:text-indigo-300 border-2 border-indigo-300 dark:border-indigo-700 font-semibold'
                                : 'bg-white dark:bg-gray-800'
                              }`}
                            data-testid={`calendar-day-${day}`}
                          >
                            <span className={`text-sm font-medium ${isToday ? 'text-indigo-800 dark:text-indigo-300' : 'text-gray-900 dark:text-white'}`}>
                              {day}
                            </span>
                            <div className="flex flex-wrap gap-1 mt-2">
                              {eventsForDay.map((event, index) => (
                                <div
                                  key={index}
                                  className={`w-1.5 h-1.5 rounded-full ${getEventColor(event)}`}
                                  title={event.title}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      }

                      return days;
                    })()}
                  </div>

                  {/* Legenda */}
                  <div className="flex items-center justify-center flex-wrap gap-6 mt-6 pt-4 border-t border-gray-200 dark:border-gray-700">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-blue-100 dark:bg-blue-900/20 rounded-full">
                        <DollarSign className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      </div>
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Receitas</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-green-100 dark:bg-green-900/20 rounded-full">
                        <CreditCard className="w-3 h-3 text-green-600 dark:text-green-400" />
                      </div>
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Pagas</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-orange-100 dark:bg-orange-900/20 rounded-full">
                        <Clock className="w-3 h-3 text-orange-600 dark:text-orange-400" />
                      </div>
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">A vencer</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-red-100 dark:bg-red-900/20 rounded-full">
                        <Clock className="w-3 h-3 text-red-600 dark:text-red-400" />
                      </div>
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Atrasadas</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Painel Lateral */}
          <div className="space-y-4">
            {/* Lista Tabular de Eventos do Período */}
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-blue-100 dark:bg-blue-900/20 rounded-lg">
                      <CalendarIcon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                        <span>Eventos do Período</span>
                        <Badge variant="outline">{filteredEvents.length} itens</Badge>
                      </h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {selectedDate ?
                          `Mostrando eventos para ${selectedDate.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}` :
                          `Todos os eventos de ${displayTitle.toLowerCase()}`
                        }
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="p-0">
                <div className="max-h-96 overflow-y-auto">
                  {/* Cabeçalho da tabela */}
                  <div className="grid grid-cols-12 gap-2 p-3 bg-muted/30 text-xs font-medium text-muted-foreground border-b sticky top-0">
                    <div className="col-span-1">Dia</div>
                    <div className="col-span-5">Título</div>
                    <div className="col-span-3">Valor</div>
                    <div className="col-span-2">Tipo</div>
                    <div className="col-span-1">Status</div>
                  </div>

                  {/* Lista de eventos */}
                  <div className="divide-y">
                    {(selectedDate ? getEventsForDate(selectedDate) : filteredEvents || []).map((event, index) => (
                      <div
                        key={event.id || index}
                        className={`grid grid-cols-12 gap-2 p-3 hover:bg-muted/50 cursor-pointer transition-colors text-sm ${index % 2 === 0 ? 'bg-background' : 'bg-muted/20'
                          }`}
                        onClick={() => handleEventClick(event)}
                        data-testid={`event-row-${event.id}`}
                      >
                        <div className="col-span-1 font-medium text-foreground">
                          {event.dueDate.getDate()}
                        </div>
                        <div className="col-span-5">
                          <div className="flex items-center gap-2">
                            <div className={`w-2 h-2 rounded-full flex-shrink-0 ${getEventColor(event)}`}></div>
                            <span className="truncate font-medium">{event.title}</span>
                          </div>
                          {event.category && (
                            <div className="text-xs text-muted-foreground mt-1">
                              {event.category.name}
                            </div>
                          )}
                        </div>
                        <div className="col-span-3">
                          <div className={`font-bold ${event.type === 'bill' ? 'text-red-600' : 'text-blue-600'
                            }`}>
                            R$ {event.amount.toFixed(2)}
                          </div>
                        </div>
                        <div className="col-span-2">
                          <Badge variant="outline" className={`text-xs ${event.type === 'bill' ? 'border-red-200 text-red-700 bg-red-50' : 'border-blue-200 text-blue-700 bg-blue-50'
                            }`}>
                            {event.type === 'bill' ? 'Conta' : 'Receita'}
                          </Badge>
                        </div>
                        <div className="col-span-1">
                          {event.type === 'bill' && (
                            <Badge variant={event.isPaid ? "default" : "secondary"} className="text-xs">
                              {event.isPaid ? '✓' : '○'}
                            </Badge>
                          )}
                          {event.type === 'income' && (
                            <Badge variant="outline" className="text-xs border-green-200 text-green-700 bg-green-50">
                              ✓
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))}

                    {(selectedDate ? getEventsForDate(selectedDate) : filteredEvents).length === 0 && (
                      <div className="text-center py-8 text-muted-foreground">
                        <CalendarIcon className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                        <p className="text-sm">
                          {selectedDate ? 'Nenhum evento nesta data' : 'Nenhum evento encontrado'}
                        </p>
                        {selectedDate && (
                          <Button
                            variant="link"
                            size="sm"
                            onClick={() => setSelectedDate(undefined)}
                            className="text-xs mt-2"
                          >
                            Ver todos os eventos do período
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Resumo Financeiro */}
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
              <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-gray-800 dark:to-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-green-100 dark:bg-green-900/20 rounded-lg">
                    <DollarSign className="w-5 h-5 text-green-600 dark:text-green-400" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Resumo do Período</h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Totais de {displayTitle.toLowerCase()}
                    </p>
                  </div>
                </div>
              </div>
              <div className="p-6">
                <div className="space-y-3">
                  <div className="flex justify-between items-center p-2 bg-blue-50 dark:bg-blue-900/20 rounded">
                    <span className="text-sm font-medium flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-blue-600" />
                      Total a Receber
                    </span>
                    <span className="font-bold text-blue-600">
                      R$ {filteredEvents
                        .filter(e => e.type === 'income')
                        .reduce((sum, e) => sum + e.amount, 0)
                        .toFixed(2)}
                    </span>
                  </div>

                  <div className="flex justify-between items-center p-2 bg-red-50 dark:bg-red-900/20 rounded">
                    <span className="text-sm font-medium flex items-center gap-2">
                      <TrendingDown className="w-4 h-4 text-red-600" />
                      Total a Pagar
                    </span>
                    <span className="font-bold text-red-600">
                      R$ {filteredEvents
                        .filter(e => e.type === 'bill')
                        .reduce((sum, e) => sum + e.amount, 0)
                        .toFixed(2)}
                    </span>
                  </div>

                  <div className="flex justify-between items-center p-2 bg-green-50 dark:bg-green-900/20 rounded">
                    <span className="text-sm font-medium flex items-center gap-2">
                      <Clock className="w-4 h-4 text-green-600" />
                      Contas Pagas
                    </span>
                    <Badge variant="outline" className="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400">
                      {filteredEvents.filter(e => e.type === 'bill' && e.isPaid).length} / {filteredEvents.filter(e => e.type === 'bill').length}
                    </Badge>
                  </div>

                  <div className="border-t pt-3">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-medium">Saldo do Período</span>
                      <span className={`font-bold ${(filteredEvents.filter(e => e.type === 'income').reduce((sum, e) => sum + e.amount, 0) -
                        filteredEvents.filter(e => e.type === 'bill').reduce((sum, e) => sum + e.amount, 0)) >= 0
                        ? 'text-green-600' : 'text-red-600'
                        }`}>
                        R$ {(filteredEvents.filter(e => e.type === 'income').reduce((sum, e) => sum + e.amount, 0) -
                          filteredEvents.filter(e => e.type === 'bill').reduce((sum, e) => sum + e.amount, 0)).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal de Detalhes do Evento */}
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{selectedEvent?.title}</DialogTitle>
              <DialogDescription>
                {selectedEvent?.type === 'bill' ? 'Conta a pagar' : 'Receita'}
              </DialogDescription>
            </DialogHeader>

            {selectedEvent && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span>Valor:</span>
                  <span className={`font-bold text-lg ${selectedEvent.type === 'bill' ? 'text-red-600' : 'text-blue-600'
                    }`}>
                    R$ {selectedEvent.amount.toFixed(2)}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span>Data:</span>
                  <span>{selectedEvent.dueDate.toLocaleDateString('pt-BR')}</span>
                </div>

                {selectedEvent.category && (
                  <div className="flex items-center justify-between">
                    <span>Categoria:</span>
                    <Badge style={{ backgroundColor: selectedEvent.category.color }}>
                      {selectedEvent.category.name}
                    </Badge>
                  </div>
                )}

                {selectedEvent.type === 'bill' && (
                  <div className="flex items-center justify-between">
                    <span>Status:</span>
                    <Badge variant={selectedEvent.isPaid ? "default" : "secondary"}>
                      {selectedEvent.isPaid ? 'Pago' : 'Pendente'}
                    </Badge>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}