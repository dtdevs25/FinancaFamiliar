import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useUserId } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn, formatCurrency } from "@/lib/utils";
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
  CreditCard
} from "lucide-react";
import { format, addWeeks, subWeeks, addMonths, subMonths, startOfWeek, endOfWeek, isSameDay, startOfMonth, endOfMonth, isValid } from "date-fns";
import { ptBR } from "date-fns/locale";
import { apiRequest } from "@/lib/queryClient";

// Utility for safe date handling to prevent crashes and timezone shifts
const safeDate = (date: any): Date | null => {
  if (!date) return null;

  if (typeof date === 'string') {
    if (date.match(/^\d{4}-\d{2}-\d{2}$/) || date.includes('T')) {
      const datePart = date.includes('T') ? date.split('T')[0] : date;
      const parts = datePart.split('-');
      if (parts.length === 3) {
        const [y, m, d] = parts.map(Number);
        return new Date(y, m - 1, d, 12, 0, 0);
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

  const generateCalendarEvents = (): CalendarEvent[] => {
    const events: CalendarEvent[] = [];
    let rangeStart: Date, rangeEnd: Date;
    
    if (viewMode === 'week') {
      rangeStart = startOfWeek(currentDate, { weekStartsOn: 0 });
      rangeEnd = endOfWeek(currentDate, { weekStartsOn: 0 });
    } else {
      rangeStart = startOfMonth(currentDate);
      rangeEnd = endOfMonth(currentDate);
    }

    if (Array.isArray(bills)) {
      bills.forEach((bill: any) => {
        if (!bill) return;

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
            const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
            if (bill.dueDay > lastDayOfMonth) return;
            const dueDate = new Date(year, month, bill.dueDay);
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
        else if (!bill.isRecurring && bill.dueDate) {
          const dueDate = safeDate(bill.dueDate);
          if (dueDate) {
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

    if (Array.isArray(incomes)) {
      incomes.forEach((income: any) => {
        if (!income) return;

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
        else if (!income.isRecurring && income.date) {
          const incomeDate = safeDate(income.date);
          if (incomeDate) {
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

    return events.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  };

  const calendarEvents = useMemo(() => {
    try {
      return generateCalendarEvents();
    } catch (e) {
      return [];
    }
  }, [bills, incomes, categories, currentDate, viewMode]);

  const navigatePrevious = () => {
    if (viewMode === 'month') setCurrentDate(subMonths(currentDate, 1));
    else setCurrentDate(subWeeks(currentDate, 1));
  };

  const navigateNext = () => {
    if (viewMode === 'month') setCurrentDate(addMonths(currentDate, 1));
    else setCurrentDate(addWeeks(currentDate, 1));
  };

  const navigateToday = () => {
    setCurrentDate(new Date());
    setSelectedDate(new Date());
  };

  const { displayRange, displayTitle } = useMemo(() => {
    if (viewMode === 'month') {
      return {
        displayRange: { start: startOfMonth(currentDate), end: endOfMonth(currentDate) },
        displayTitle: format(currentDate, 'MMMM yyyy', { locale: ptBR })
      };
    } else {
      const weekStart = startOfWeek(currentDate, { weekStartsOn: 0 });
      const weekEnd = endOfWeek(currentDate, { weekStartsOn: 0 });
      return {
        displayRange: { start: weekStart, end: weekEnd },
        displayTitle: `${format(weekStart, 'dd/MM', { locale: ptBR })} - ${format(weekEnd, 'dd/MM/yyyy', { locale: ptBR })}`
      };
    }
  }, [currentDate, viewMode]);

  const filteredEvents = useMemo(() => {
    let events = calendarEvents;
    if (filterType !== 'all') events = events.filter(event => event.type === (filterType === 'bills' ? 'bill' : 'income'));
    if (filterCategory !== 'all') events = events.filter(event => event.category?.id === filterCategory);
    if (filterStatus !== 'all') {
      events = events.filter(event => {
        if (event.type === 'income') return true;
        return filterStatus === 'paid' ? event.isPaid : !event.isPaid;
      });
    }
    if (searchText) events = events.filter(event => event.title.toLowerCase().includes(searchText.toLowerCase()));
    return events;
  }, [calendarEvents, filterType, filterCategory, filterStatus, searchText]);

  const getEventsForDate = (date: Date) => {
    return filteredEvents.filter(event => isSafeSameDay(event.dueDate, date));
  };

  const getEventColor = (event: CalendarEvent) => {
    if (event.type === 'income') return 'bg-blue-500';
    if (event.isPaid) return 'bg-green-500';
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const due = new Date(event.dueDate);
    due.setHours(0, 0, 0, 0);
    return due < now ? 'bg-red-500' : 'bg-orange-500';
  };

  const handleEventClick = (event: CalendarEvent) => {
    setSelectedEvent(event);
    setIsModalOpen(true);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6 pt-10 lg:pt-0">
        <div className="space-y-1">
          <h1 className="text-3xl font-black text-foreground tracking-tight flex items-center gap-3">
            <CalendarIcon className="w-8 h-8 text-[#0a2342] dark:text-white" strokeWidth={2.5} />
            Calendário Financeiro
          </h1>
          <p className="text-sm text-muted-foreground font-medium">
            Visualize e gerencie seus compromissos financeiros
          </p>
        </div>

        <div className="flex items-center gap-3 w-full lg:w-auto overflow-x-auto no-scrollbar pb-1">
          <Button
            variant={showFilters ? "default" : "outline"}
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
            className={`h-10 px-4 rounded-full font-black text-[10px] uppercase tracking-widest transition-all ${
              showFilters ? 'bg-[#0a2342] text-white' : 'glass border-white/40 text-muted-foreground'
            }`}
          >
            <Filter size={16} className="mr-2" />
            Filtros
          </Button>

          <div className="flex bg-white/40 dark:bg-black/20 p-1 rounded-full border border-white/20">
            <button
              onClick={() => setViewMode('month')}
              className={`px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${
                viewMode === 'month' ? 'bg-[#0a2342] text-white shadow-md' : 'text-muted-foreground hover:bg-white/50'
              }`}
            >
              Mês
            </button>
            <button
              onClick={() => setViewMode('week')}
              className={`px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${
                viewMode === 'week' ? 'bg-[#0a2342] text-white shadow-md' : 'text-muted-foreground hover:bg-white/50'
              }`}
            >
              Semana
            </button>
          </div>
        </div>
      </div>

      {showFilters && (
        <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden mb-8 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-[#0a2342]/10 rounded-2xl text-[#0a2342] dark:text-white border border-[#0a2342]/20">
                <Filter className="w-6 h-6" strokeWidth={2.5} />
              </div>
              <div>
                <h3 className="text-lg font-black text-[#0a2342] dark:text-white uppercase tracking-tight">Filtros Avançados</h3>
                <p className="text-[10px] text-muted-foreground font-black uppercase tracking-widest opacity-70">Personalize sua visualização</p>
              </div>
            </div>
          </div>
          <div className="p-6 text-foreground">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest">Buscar:</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Nome da conta..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    className="pl-10 h-10 rounded-full glass border-white/40 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest">Tipo:</label>
                <div className="flex bg-white/40 dark:bg-black/20 p-1 rounded-full border border-white/20 h-10 items-center">
                  <button onClick={() => setFilterType('all')} className={`flex-1 h-full rounded-full text-[9px] font-black uppercase tracking-tighter transition-all ${filterType === 'all' ? 'bg-[#0a2342] text-white' : 'text-muted-foreground'}`}>Todos</button>
                  <button onClick={() => setFilterType('bills')} className={`flex-1 h-full rounded-full text-[9px] font-black uppercase tracking-tighter transition-all ${filterType === 'bills' ? 'bg-[#0a2342] text-white' : 'text-muted-foreground'}`}>Contas</button>
                  <button onClick={() => setFilterType('income')} className={`flex-1 h-full rounded-full text-[9px] font-black uppercase tracking-tighter transition-all ${filterType === 'income' ? 'bg-[#0a2342] text-white' : 'text-muted-foreground'}`}>Receitas</button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest">Categoria:</label>
                <Select value={filterCategory} onValueChange={setFilterCategory}>
                  <SelectTrigger className="h-10 rounded-full glass border-white/40 text-xs font-bold uppercase tracking-wider">
                    <SelectValue placeholder="Todas" />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl border-none shadow-2xl glass font-bold text-xs uppercase">
                    <SelectItem value="all">Todas</SelectItem>
                    {categories.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest">Status:</label>
                <Select value={filterStatus} onValueChange={(v: any) => setFilterStatus(v)}>
                  <SelectTrigger className="h-10 rounded-full glass border-white/40 text-xs font-bold uppercase tracking-wider">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl border-none shadow-2xl glass font-bold text-xs uppercase">
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="paid">Pago</SelectItem>
                    <SelectItem value="unpaid">Pendente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-6 border-t border-white/20">
              <div className="flex items-center gap-2">
                <Badge className="bg-emerald-600 text-white font-black text-[9px] uppercase tracking-tighter px-3 py-1 rounded-full">
                  {filteredEvents.filter(e => e.type === 'income').length} Receitas
                </Badge>
                <Badge className="bg-red-600 text-white font-black text-[9px] uppercase tracking-tighter px-3 py-1 rounded-full">
                  {filteredEvents.filter(e => e.type === 'bill').length} Contas
                </Badge>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setFilterType('all'); setFilterCategory('all'); setFilterStatus('all'); setSearchText(''); }}
                className="h-8 rounded-full text-[10px] font-black uppercase tracking-widest text-muted-foreground hover:bg-[#0a2342] hover:text-white"
              >
                Limpar Filtros
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden mb-8">
        <div className="bg-gradient-to-r from-emerald-50 to-green-50 dark:from-white/5 dark:to-white/10 px-6 py-6 border-b border-white/40 text-foreground">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <Button variant="outline" size="icon" onClick={navigatePrevious} className="h-10 w-10 rounded-full glass border-white/40"><ChevronLeft size={20} /></Button>
              <Button variant="outline" onClick={navigateToday} className="h-10 px-6 rounded-full glass border-white/40 font-black text-[11px] uppercase tracking-widest">Hoje</Button>
              <Button variant="outline" size="icon" onClick={navigateNext} className="h-10 w-10 rounded-full glass border-white/40"><ChevronRight size={20} /></Button>
            </div>
            <h2 className="text-3xl font-black text-[#0a2342] dark:text-white uppercase tracking-tight capitalize">
              {displayTitle}
            </h2>
            <div className="flex flex-col items-end">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase text-emerald-600">Entradas:</span>
                <span className="text-lg font-black text-emerald-600">{formatCurrency(filteredEvents.filter(e => e.type === 'income').reduce((sum, e) => sum + e.amount, 0))}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase text-red-600">Saídas:</span>
                <span className="text-lg font-black text-red-600">{formatCurrency(filteredEvents.filter(e => e.type === 'bill').reduce((sum, e) => sum + e.amount, 0))}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden h-full">
            <div className="bg-gradient-to-r from-[#0a2342]/10 to-[#1a3a5f]/10 dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40">
              <h3 className="text-lg font-black text-[#0a2342] dark:text-white uppercase tracking-tight">Grade de Compromissos</h3>
            </div>
            <div className="p-6 text-foreground">
              <div className="grid grid-cols-7 gap-2 mb-4">
                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(day => (
                  <div key={day} className="p-3 text-center font-bold bg-muted/50 rounded-lg text-xs uppercase tracking-widest">{day}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-2">
                {(() => {
                  const year = currentDate.getFullYear();
                  const month = currentDate.getMonth();
                  const daysInMonth = new Date(year, month + 1, 0).getDate();
                  const firstDay = new Date(year, month, 1).getDay();
                  const calendar = [];
                  for (let i = 0; i < firstDay; i++) calendar.push(<div key={`empty-${i}`} className="p-3 min-h-[80px] bg-muted/20 rounded-lg" />);
                  for (let day = 1; day <= daysInMonth; day++) {
                    const date = new Date(year, month, day);
                    const dayEvents = getEventsForDate(date);
                    const isSelected = selectedDate && isSameDay(date, selectedDate);
                    calendar.push(
                      <div 
                        key={day} 
                        onClick={() => setSelectedDate(date)}
                        className={`p-3 min-h-[80px] rounded-lg border transition-all cursor-pointer ${isSelected ? 'border-[#0a2342] ring-2 ring-[#0a2342]/20 bg-white shadow-md' : 'border-white/20 bg-white/50 hover:bg-white'} dark:bg-black/20`}
                      >
                        <span className="text-sm font-black">{day}</span>
                        <div className="flex flex-wrap gap-1 mt-2">
                          {dayEvents.map((e, idx) => (
                            <div key={idx} className={`w-2 h-2 rounded-full ${getEventColor(e)}`} />
                          ))}
                        </div>
                      </div>
                    );
                  }
                  return calendar;
                })()}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden">
            <div className="bg-gradient-to-r from-[#0a2342]/10 to-[#1a3a5f]/10 dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40">
              <h3 className="text-lg font-black text-[#0a2342] dark:text-white uppercase tracking-tight">Eventos</h3>
            </div>
            <div className="p-4 max-h-[500px] overflow-y-auto text-foreground">
              <div className="space-y-3">
                {(selectedDate ? getEventsForDate(selectedDate) : filteredEvents).map((event, idx) => (
                  <div 
                    key={idx} 
                    onClick={() => handleEventClick(event)}
                    className="p-4 bg-muted/30 rounded-2xl border border-white/20 hover:bg-muted/50 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <Badge className={`text-[9px] font-black uppercase ${event.type === 'bill' ? 'bg-red-500/10 text-red-600' : 'bg-blue-500/10 text-blue-600'}`}>
                        {event.type === 'bill' ? 'Conta' : 'Receita'}
                      </Badge>
                      <span className="text-[10px] font-black uppercase text-muted-foreground opacity-70">
                        {format(event.dueDate, 'dd/MM/yyyy')}
                      </span>
                    </div>
                    <p className="font-bold text-sm mb-1 group-hover:text-[#0a2342] transition-colors">{event.title}</p>
                    <span className={`text-xs font-black ${event.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>{formatCurrency(event.amount)}</span>
                  </div>
                ))}
                {(selectedDate ? getEventsForDate(selectedDate) : filteredEvents).length === 0 && (
                  <div className="py-12 text-center text-muted-foreground font-medium text-sm italic">
                    Nenhum evento para mostrar
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="rounded-3xl border-none shadow-2xl glass">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black text-[#0a2342] uppercase tracking-tight italic">Detalhes do Evento</DialogTitle>
            <DialogDescription className="font-medium">Confira os dados da sua operação financeira</DialogDescription>
          </DialogHeader>
          <div className="space-y-6 pt-4">
            <div className="glass p-6 rounded-2xl border-white/20 flex flex-col items-center text-center">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-1">{selectedEvent?.title}</p>
              <p className={`text-4xl font-black italic ${selectedEvent?.type === 'bill' ? 'text-red-600' : 'text-emerald-600'}`}>
                R$ {selectedEvent?.amount.toFixed(2)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 glass rounded-xl border-white/20">
                <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground mb-1">Data</p>
                <p className="font-bold text-foreground">{selectedEvent ? format(selectedEvent.dueDate, 'dd/MM/yyyy') : '-'}</p>
              </div>
              <div className="p-4 glass rounded-xl border-white/20">
                <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground mb-1">Status</p>
                <Badge className={selectedEvent?.isPaid ? "bg-green-600" : "bg-orange-500"}>
                  {selectedEvent?.isPaid ? 'Pago' : 'Pendente'}
                </Badge>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}