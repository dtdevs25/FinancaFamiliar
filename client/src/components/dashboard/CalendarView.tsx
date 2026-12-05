import { useState } from "react";
import type { Bill, Income } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Calendar, ChevronLeft, ChevronRight, DollarSign, CreditCard, AlertCircle, Clock, User, ExternalLink } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

interface CalendarViewProps {
  bills: Bill[];
  incomes: Income[];
}

interface GoogleEvent {
  id: string;
  summary: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  htmlLink: string;
}

export default function CalendarView({ bills, incomes }: CalendarViewProps) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [isDayModalOpen, setIsDayModalOpen] = useState(false);

  const { data: googleEvents = [] } = useQuery<GoogleEvent[]>({
    queryKey: ["/api/calendar/events"],
  });

  const currentMonth = currentDate.getMonth();
  const currentYear = currentDate.getFullYear();
  const today = new Date().getDate();

  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();

  const previousMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
  };

  const isSameDay = (eventDate: string | undefined, day: number) => {
    if (!eventDate) return false;

    // Robust date parsing handling timezone offset
    let d = new Date(eventDate);

    // Check if it's likely an ISO string that might shift
    if (typeof eventDate === 'string') {
      let datePart = '';
      if (eventDate.includes('T')) {
        datePart = eventDate.split('T')[0];
      } else if (eventDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
        datePart = eventDate;
      }

      if (datePart) {
        const parts = datePart.split('-');
        if (parts.length === 3) {
          const [y, m, dom] = parts.map(Number);
          // Compare strictly with the split parts to avoid timezone shift
          return dom === day && (m - 1) === currentMonth && y === currentYear;
        }
      }
    }

    // Fallback for Date objects or other formats
    return d.getDate() === day && d.getMonth() === currentMonth && d.getFullYear() === currentYear;
  };

  const getGoogleEventsForDay = (day: number) => {
    return googleEvents.filter(ev => {
      const dateStr = ev.start.dateTime || ev.start.date;
      return isSameDay(dateStr, day);
    });
  };

  const getEventsForDay = (day: number) => {
    const events: Array<{ type: string; color: string; title: string }> = [];
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const checkDate = new Date(currentYear, currentMonth, day);

    // Check for bills due on this day
    const dayBills = getBillsForDay(day);
    dayBills.forEach(bill => {
      if (bill.isPaid) {
        events.push({
          type: 'bill-paid',
          color: 'bg-green-500',
          title: `Pago: ${bill.name}`
        });
      } else if (checkDate < now) {
        events.push({
          type: 'bill-overdue',
          color: 'bg-red-500',
          title: `Vencido: ${bill.name}`
        });
      } else {
        events.push({
          type: 'bill-due',
          color: 'bg-orange-500',
          title: `A Vencer: ${bill.name}`
        });
      }
    });

    // Check for incomes on this day
    const dayIncomes = getIncomesForDay(day);
    dayIncomes.forEach(income => {
      events.push({
        type: 'income',
        color: 'bg-blue-500',
        title: `Receita: ${income.source}`
      });
    });

    // Google Events
    const dayGoogleEvents = getGoogleEventsForDay(day);
    dayGoogleEvents.forEach(ev => {
      events.push({
        type: 'google',
        color: 'bg-indigo-500',
        title: `Google: ${ev.summary}`
      });
    });

    return events;
  };

  const getBillsForDay = (day: number) => {
    return bills.filter(bill => {
      // Cartão de crédito com fatura zerada no mês não gera vencimento
      if (bill.isCreditCard && bill.cardType !== "benefit" && Number(bill.amount || 0) <= 0) {
        return false;
      }
      // Recorrente: verifica apenas o dia
      if (bill.isRecurring && bill.dueDay === day) return true;
      // Única: verifica data completa (Dia, Mês e Ano do calendário atual)
      if (!bill.isRecurring && bill.dueDate) {
        return isSameDay(bill.dueDate.toString(), day);
      }
      return false;
    });
  };

  const getIncomesForDay = (day: number) => {
    return incomes.filter(income => {
      if (income.isRecurring && income.receiptDay === day) return true;
      if (!income.isRecurring && income.date) {
        return isSameDay(income.date.toString(), day);
      }
      return false;
    });
  };

  const handleDayClick = (day: number) => {
    setSelectedDay(day);
    setIsDayModalOpen(true);
  };

  const formatCurrency = (amount: string) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(parseFloat(amount));
  };

  const renderCalendarDays = () => {
    const days = [];

    // Add empty cells for days before the first day of the month
    for (let i = 0; i < firstDayOfMonth; i++) {
      const prevMonthDate = new Date(currentYear, currentMonth, 0).getDate() - firstDayOfMonth + i + 1;
      days.push(
        <div key={`prev-${i}`} className="p-3 text-gray-400 dark:text-gray-600 bg-gray-50/50 dark:bg-gray-800/50 rounded-lg">
          <span className="text-sm">{prevMonthDate}</span>
        </div>
      );
    }

    // Add days of the current month
    for (let day = 1; day <= daysInMonth; day++) {
      const events = getEventsForDay(day);
      const isToday = day === today && currentMonth === new Date().getMonth() && currentYear === new Date().getFullYear();

      days.push(
        <div
          key={day}
          onClick={() => handleDayClick(day)}
          className={`p-3 relative min-h-[60px] rounded-lg transition-all duration-200 cursor-pointer ${events.length > 0
            ? 'hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-200 dark:hover:border-blue-800'
            : 'hover:bg-gray-100 dark:hover:bg-gray-700/50'
            } ${isToday
              ? 'bg-gradient-to-br from-indigo-100 to-purple-100 dark:from-indigo-900/30 dark:to-purple-900/30 text-indigo-800 dark:text-indigo-300 border-2 border-indigo-300 dark:border-indigo-700 font-semibold'
              : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700'
            }`}
          data-testid={`calendar-day-${day}`}
        >
          <span className={`text-sm font-medium ${isToday ? 'text-indigo-800 dark:text-indigo-300' : 'text-gray-900 dark:text-white'}`}>{day}</span>
          <div className="flex flex-wrap gap-1 mt-2">
            {events.map((event, index) => (
              <div
                key={index}
                className={`w-1.5 h-1.5 rounded-full ${event.color}`}
                title={event.title}
              ></div>
            ))}
          </div>
        </div>
      );
    }

    return days;
  };

  const monthNames = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  const weekDays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  return (
    <div className="glass animate-in overflow-hidden border-none shadow-md rounded-3xl">
        <div className="px-6 py-5 border-b border-border/50 bg-sky-500/10 transition-colors">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-sky-500 rounded-2xl text-white shadow-lg shadow-sky-500/20">
                <Calendar className="w-5 h-5" />
              </div>
            <div>
              <h3 className="text-base font-black text-sky-700 dark:text-sky-400 uppercase tracking-wider">
                {monthNames[currentMonth]} {currentYear}
              </h3>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={previousMonth}
              className="h-8 w-8 p-0"
              data-testid="button-previous-month"
            >
              <ChevronLeft size={16} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={nextMonth}
              className="h-8 w-8 p-0"
              data-testid="button-next-month"
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      </div>

      <div className="p-6">
        {/* Week day headers */}
        <div className="grid grid-cols-7 gap-2 text-center text-sm mb-4">
          {weekDays.map((day) => (
            <div key={day} className="p-3 font-semibold text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 rounded-lg">
              {day}
            </div>
          ))}
        </div>

        {/* Calendar grid */}
        <div className="grid grid-cols-7 gap-2 text-sm mb-6">
          {renderCalendarDays()}
        </div>

        {/* Legend */}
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
              <CreditCard className="w-3 h-3 text-orange-600 dark:text-orange-400" />
            </div>
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">A vencer</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-red-100 dark:bg-red-900/20 rounded-full">
              <AlertCircle className="w-3 h-3 text-red-600 dark:text-red-400" />
            </div>
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Atrasadas</span>
          </div>
        </div>

        {/* Modal de Detalhes do Dia */}
        <Dialog open={isDayModalOpen} onOpenChange={(open) => {
          setIsDayModalOpen(open);
          if (!open) setSelectedDay(null);
        }}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Calendar className="text-indigo-600" size={20} />
                Detalhes do Dia {selectedDay}
              </DialogTitle>
              <DialogDescription>
                {monthNames[currentMonth]} {currentYear} - Veja todas as contas e receitas para este dia
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6">
              {selectedDay && getBillsForDay(selectedDay).length > 0 && (
                <div>
                  <h4 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <CreditCard className="text-amber-600" size={18} />
                    Contas a Vencer ({getBillsForDay(selectedDay).length})
                  </h4>
                  <div className="space-y-3">
                    {getBillsForDay(selectedDay).map((bill) => {
                      const isOverdue = selectedDay && selectedDay < today;
                      return (
                        <div key={bill.id} className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <h5 className="font-medium text-gray-900 dark:text-white">{bill.name}</h5>
                              {bill.description && (
                                <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{bill.description}</p>
                              )}
                              <div className="flex items-center gap-4 mt-2">
                                <div className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
                                  <Clock size={14} />
                                  <span>Vence dia {bill.dueDay}</span>
                                </div>
                                {bill.isPaid && (
                                  <Badge className="bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300">
                                    Pago
                                  </Badge>
                                )}
                                {isOverdue && !bill.isPaid && (
                                  <Badge variant="destructive">
                                    Atrasado
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-lg font-semibold text-gray-900 dark:text-white">
                                {formatCurrency(bill.amount)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedDay && getIncomesForDay(selectedDay).length > 0 && (
                <div>
                  <h4 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <DollarSign className="text-green-600" size={18} />
                    Receitas ({getIncomesForDay(selectedDay).length})
                  </h4>
                  <div className="space-y-3">
                    {getIncomesForDay(selectedDay).map((income) => (
                      <div key={income.id} className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg border border-green-200 dark:border-green-800">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <h5 className="font-medium text-gray-900 dark:text-white">{income.source}</h5>
                            {income.description && (
                              <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{income.description}</p>
                            )}
                            <div className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 mt-2">
                              <User size={14} />
                              <span>Dia {income.receiptDay}</span>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-lg font-semibold text-green-700 dark:text-green-400">
                              {formatCurrency(income.amount)}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedDay && getGoogleEventsForDay(selectedDay).length > 0 && (
                <div>
                  <h4 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <Calendar className="text-blue-600" size={18} />
                    Google Agenda ({getGoogleEventsForDay(selectedDay).length})
                  </h4>
                  <div className="space-y-3">
                    {getGoogleEventsForDay(selectedDay).map((ev) => (
                      <div key={ev.id} className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <h5 className="font-medium text-gray-900 dark:text-white">{ev.summary}</h5>
                            <div className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 mt-2">
                              <Clock size={14} />
                              <span>
                                {ev.start.dateTime
                                  ? new Date(ev.start.dateTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                                  : 'Dia Todo'}
                              </span>
                            </div>
                          </div>
                          {ev.htmlLink && (
                            <div className="text-right">
                              <a href={ev.htmlLink} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800">
                                <ExternalLink size={16} />
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedDay && getBillsForDay(selectedDay).length === 0 && getIncomesForDay(selectedDay).length === 0 && getGoogleEventsForDay(selectedDay).length === 0 && (
                <div className="text-center py-8">
                  <Calendar className="mx-auto text-gray-400 mb-4" size={48} />
                  <h5 className="text-lg font-medium text-gray-500 dark:text-gray-400">Nenhum evento neste dia</h5>
                  <p className="text-sm text-gray-400 dark:text-gray-500 mt-2">Não há contas ou receitas programadas para este dia.</p>
                </div>
              )}

              {/* Summary */}
              {selectedDay && (getBillsForDay(selectedDay).length > 0 || getIncomesForDay(selectedDay).length > 0) && (
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-2">Resumo do Dia</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Total em Contas:</p>
                      <p className="text-lg font-semibold text-red-600 dark:text-red-400">
                        {formatCurrency(
                          getBillsForDay(selectedDay || 0)
                            .reduce((sum, bill) => sum + parseFloat(bill.amount), 0)
                            .toString()
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Total em Receitas:</p>
                      <p className="text-lg font-semibold text-green-600 dark:text-green-400">
                        {formatCurrency(
                          getIncomesForDay(selectedDay || 0)
                            .reduce((sum, income) => sum + parseFloat(income.amount), 0)
                            .toString()
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
