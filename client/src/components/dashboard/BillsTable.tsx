import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Bill, Category } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Calendar, Check, CheckCircle2, CreditCard, DollarSign, Edit, Plus, Trash2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CategoryIcon } from "@/components/ui/category-icon";
import { ExpandButton } from "@/components/ui/expand-button";
import CreditCardStatementModal from "@/components/modals/CreditCardStatementModal";
import { formatCurrency, getInstallmentProgress } from "@/lib/utils";
import { getFrequentValues, saveFrequentValue, removeFrequentValue } from "@/lib/recentSuggestions";

interface BillsTableProps {
  bills: Bill[];
  categories: Category[];
  onAddBill: () => void;
  selectedDate: Date;
}

export default function BillsTable({ bills, categories, onAddBill, selectedDate }: BillsTableProps) {
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [selectedCardBill, setSelectedCardBill] = useState<Bill | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isUnpayConfirmModalOpen, setIsUnpayConfirmModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [editAmount, setEditAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentMethodName, setPaymentMethodName] = useState("");
  const [selectedBenefitCardId, setSelectedBenefitCardId] = useState("");
  const [statusFilter, setStatusFilter] = useState<"pending" | "paid">("pending");
  const [suggestionsTick, setSuggestionsTick] = useState(0);

  const benefitCards = bills.filter((b) => b.isCreditCard && b.cardType === "benefit");
  const creditCards = bills.filter((b) => b.isCreditCard && b.cardType !== "benefit");
  const frequentPaymentSources = getFrequentValues(
    "paymentSources",
    bills.map((b) => b.paymentSource),
    8
  );
  void suggestionsTick;
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const updateBillMutation = useMutation({
    mutationFn: async ({ billId, updateData }: { billId: string; updateData: any }) => {
      return apiRequest("PATCH", `/api/bills/${billId}`, updateData);
    },
    onSuccess: () => {
      toast({
        title: "Conta atualizada",
        description: "As informações da conta foram atualizadas com sucesso.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard", "default-user-id"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      setIsEditModalOpen(false);
      setSelectedBill(null);
      setEditAmount("");
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao atualizar a conta.",
        variant: "destructive",
      });
    },
  });

  const markAsPaidMutation = useMutation({
    mutationFn: async ({ billId, paymentData }: { billId: string; paymentData: any }) => {
      const payload: Record<string, any> = {
        isPaid: true,
        paymentDate: paymentData.paymentDate,
        paymentMethod: paymentData.paymentMethod,
        paymentSource: paymentData.paymentSource || paymentData.paymentMethodName || undefined,
      };
      if (paymentData.parentBillId) {
        payload.parentBillId = paymentData.parentBillId;
      }
      return apiRequest("PATCH", `/api/bills/${billId}`, payload);
    },
    onSuccess: () => {
      toast({
        title: "Despesa marcada como paga",
        description: selectedBenefitCardId
          ? "Pagamento registrado e descontado do saldo do VR."
          : "O pagamento foi registrado com sucesso.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      setIsPaymentModalOpen(false);
      setSelectedBill(null);
      setPaymentDate("");
      setPaymentMethod("");
      setPaymentMethodName("");
      setSelectedBenefitCardId("");
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao marcar conta como paga.",
        variant: "destructive",
      });
    },
  });

  const markAsUnpaidMutation = useMutation({
    mutationFn: async (billId: string) => {
      return apiRequest("PATCH", `/api/bills/${billId}`, {
        isPaid: false,
        paymentDate: null,
        paymentMethod: null,
        paymentMethodName: null
      });
    },
    onSuccess: () => {
      toast({
        title: "Conta desmarcada como paga",
        description: "A conta voltou para o status pendente e pode ser editada.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard", "default-user-id"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      setIsUnpayConfirmModalOpen(false);
      // Abrir modal de edição após desmarcar como paga
      if (selectedBill) {
        setEditAmount(selectedBill.amount);
        setIsEditModalOpen(true);
      }
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao desmarcar conta como paga.",
        variant: "destructive",
      });
    },
  });

  const deleteBillMutation = useMutation({
    mutationFn: async (billId: string) => {
      return apiRequest("DELETE", `/api/bills/${billId}`);
    },
    onSuccess: () => {
      toast({
        title: "Conta excluída",
        description: "A conta foi removida com sucesso.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard", "default-user-id"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      setIsDeleteModalOpen(false);
      setSelectedBill(null);
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao excluir conta.",
        variant: "destructive",
      });
    },
  });

  const getBillStatus = (bill: Bill) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let billDate: Date;
    if (bill.isRecurring && bill.dueDay !== null) {
      billDate = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), bill.dueDay);
    } else if (bill.dueDate) {
      // Manually parse strings "YYYY-MM-DD" to prevent timezone shifts (UTC to Local)
      // This ensures 2026-01-12 becomes Jan 12th 00:00 Local Time
      const dateStr = String(bill.dueDate).split('T')[0];
      const [year, month, day] = dateStr.split('-').map(Number);
      billDate = new Date(year, month - 1, day);
    } else {
      // Fallback if somehow both are missing
      billDate = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    }
    billDate.setHours(0, 0, 0, 0);

    const diffTime = billDate.getTime() - today.getTime();
    const daysUntilDue = Math.round(diffTime / (1000 * 60 * 60 * 24));

    if (bill.isPaid) {
      return { status: "Pago", className: "bg-success/10 text-success", daysText: "Pago" };
    }

    if (daysUntilDue < 0) {
      return {
        status: "Atrasado",
        className: "bg-destructive/10 text-destructive",
        daysText: `Vencido há ${Math.abs(daysUntilDue)} dia(s)`
      };
    }

    if (daysUntilDue === 0) {
      return {
        status: "Vence hoje",
        className: "bg-warning/10 text-warning",
        daysText: "Vence hoje"
      };
    }

    if (daysUntilDue <= 3) {
      return {
        status: "Pendente",
        className: "bg-warning/10 text-warning",
        daysText: `Em ${daysUntilDue} dia(s)`
      };
    }

    return {
      status: "Agendado",
      className: "bg-muted/20 text-muted-foreground",
      daysText: `Em ${daysUntilDue} dia(s)`
    };
  };

  const getCategoryIcon = (categoryId: number | null) => {
    if (categoryId === null) return "fas fa-tag";
    const category = categories.find(c => c.id === categoryId);
    return category?.icon || "fas fa-tag";
  };



  const formatDueDate = (bill: Bill) => {
    if (!bill.isRecurring && bill.dueDate) {
      const d = new Date(bill.dueDate);
      // Use UTC to avoid timezone shift for the date stored as string
      return `${d.getUTCDate().toString().padStart(2, '0')}/${(d.getUTCMonth() + 1).toString().padStart(2, '0')}/${d.getUTCFullYear()}`;
    }
    // For recurring bills, show as being in the selected month
    const dueDay = bill.dueDay ?? 1;
    return `${dueDay.toString().padStart(2, '0')}/${(selectedDate.getMonth() + 1).toString().padStart(2, '0')}/${selectedDate.getFullYear()}`;
  };

  const handleEditClick = (bill: Bill) => {
    setSelectedBill(bill);

    if (bill.isPaid) {
      // Se a conta está paga, mostrar modal de confirmação
      setIsUnpayConfirmModalOpen(true);
    } else {
      // Se não está paga, abrir modal de edição normalmente
      setEditAmount(bill.amount);
      setIsEditModalOpen(true);
    }
  };

  const handleEditSubmit = () => {
    if (selectedBill && editAmount) {
      updateBillMutation.mutate({
        billId: String(selectedBill.id),
        updateData: { amount: editAmount }
      });
    }
  };

  const handlePaymentClick = (bill: Bill) => {
    setSelectedBill(bill);
    setPaymentDate(new Date().toISOString().split('T')[0]); // Today's date
    setIsPaymentModalOpen(true);
  };

  const handlePaymentSubmit = () => {
    if (selectedBill && paymentDate && paymentMethod) {
      const paymentData: any = {
        paymentDate,
        paymentMethod
      };

      if ((paymentMethod === "benefit_card" || paymentMethod === "credit_card") && selectedBenefitCardId) {
        const chosenCard = [...benefitCards, ...creditCards].find((c) => String(c.id) === selectedBenefitCardId);
        if (chosenCard) {
          paymentData.paymentSource = chosenCard.name;
          if (selectedBill.isRecurring === false) {
            paymentData.parentBillId = chosenCard.id;
          }
        }
      } else if (paymentMethodName.trim()) {
        paymentData.paymentMethodName = paymentMethodName.trim();
        saveFrequentValue("paymentSources", paymentMethodName.trim());
        setSuggestionsTick((t) => t + 1);
      }

      markAsPaidMutation.mutate({
        billId: String(selectedBill.id),
        paymentData
      });
    }
  };

  const handleUnpayConfirm = () => {
    if (selectedBill) {
      markAsUnpaidMutation.mutate(String(selectedBill.id));
    }
  };

  const handleDeleteClick = (bill: Bill) => {
    setSelectedBill(bill);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteConfirm = () => {
    if (selectedBill) {
      deleteBillMutation.mutate(String(selectedBill.id));
    }
  };

  const getPaymentMethods = () => [
    { value: "benefit_card", label: "🍽️ Vale / Benefício (VR)" },
    { value: "pix", label: "PIX" },
    { value: "credit_card", label: "Cartão de Crédito" },
    { value: "debit_card", label: "Cartão de Débito" },
    { value: "checking", label: "Conta Corrente" },
    { value: "savings", label: "Poupança" },
    { value: "cash", label: "Dinheiro" },
    { value: "bank_slip", label: "Boleto" },
  ];

  const monthBills = bills.filter((bill) => {
    // Ocultar cartões de crédito com fatura zerada no mês (não há o que pagar)
    if (bill.isCreditCard && bill.cardType !== "benefit" && Number(bill.amount || 0) <= 0) {
      return false;
    }
    // Ocultar VRs removidos/zerados neste mês e sem consumos
    if (
      bill.isCreditCard &&
      bill.cardType === "benefit" &&
      Number((bill as any).depositedAmount ?? bill.amount ?? 0) <= 0 &&
      Number(bill.amount || 0) <= 0
    ) {
      return false;
    }
    const isRecurring = bill.isRecurring !== false;
    if (isRecurring && bill.dueDay !== null) {
      const billDate = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), bill.dueDay);
      if (bill.recurringStartDate && new Date(bill.recurringStartDate) > billDate) return false;
      if (bill.recurringEndDate && new Date(bill.recurringEndDate) < billDate) return false;
      return true;
    }
    if (bill.dueDate) {
      const d = new Date(bill.dueDate);
      return d.getUTCMonth() === selectedDate.getMonth() && d.getUTCFullYear() === selectedDate.getFullYear();
    }
    return false;
  });

  const pendingBills = monthBills.filter((b) => !b.isPaid);
  const paidBills = monthBills.filter((b) => b.isPaid);
  const displayedBills = statusFilter === "paid" ? paidBills : pendingBills;

  const pendingBillsTotal = pendingBills.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const paidBillsTotal = paidBills.reduce((sum, b) => sum + Number(b.amount || 0), 0);

  return (
    <>
      <div className="glass animate-in overflow-hidden shadow-md rounded-3xl" style={{ animationDelay: '600ms' }}>
        <div className="px-6 py-5 border-b border-[#d4af37]/25 bg-purple-500/10 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-gradient-to-br from-[#b8860b] via-[#d4af37] to-[#9a6f07] rounded-2xl text-[#0b0518] shadow-lg shadow-[#d4af37]/20">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white uppercase tracking-wider">Despesas</h3>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <button
                    type="button"
                    onClick={() => setStatusFilter("pending")}
                    title="Clique para ver as despesas pendentes do mês"
                    className={`text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full border transition-all cursor-pointer ${
                      statusFilter === "pending"
                        ? "bg-[#d4af37]/25 border-[#d4af37] text-[#f3d87d] shadow-sm shadow-[#d4af37]/20"
                        : "bg-purple-950/50 border-white/10 text-purple-200/70 hover:border-[#d4af37]/50 hover:text-[#f3d87d]"
                    }`}
                  >
                    {pendingBillsTotal === 0
                      ? "Tudo pago ✓"
                      : `Falta pagar: ${formatCurrency(pendingBillsTotal)} (${pendingBills.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter("paid")}
                    title="Clique para ver apenas as despesas já pagas neste mês"
                    className={`text-[11px] font-semibold tabular-nums px-2.5 py-0.5 rounded-full border transition-all cursor-pointer ${
                      statusFilter === "paid"
                        ? "bg-emerald-500/25 border-emerald-400 text-emerald-300 shadow-sm shadow-emerald-500/20"
                        : "bg-purple-950/50 border-white/10 text-emerald-400/80 hover:border-emerald-400/60 hover:text-emerald-300"
                    }`}
                  >
                    Pago: {formatCurrency(paidBillsTotal)} ({paidBills.length})
                  </button>
                </div>
              </div>
            </div>
            <ExpandButton
              onClick={onAddBill}
              icon={<Plus size={18} strokeWidth={2.75} />}
              label="Nova Despesa"
              variant="gold"
              data-testid="button-add-bill"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-muted/30 border-b border-border/50">
                <th className="text-left py-3 px-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Despesa</th>
                <th className="text-left py-3 px-3 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Vencimento</th>
                <th className="text-right py-3 px-3 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Valor</th>
                <th className="text-center py-3 px-2 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Status</th>
                <th className="text-right py-3 px-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {displayedBills.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center">
                    {statusFilter === "paid" ? (
                      <p className="text-sm text-muted-foreground">
                        Nenhuma despesa paga ainda neste mês.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-sm font-semibold text-emerald-400">
                          Todas as despesas deste mês estão pagas! ✓
                        </p>
                        {paidBills.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setStatusFilter("paid")}
                            className="text-xs font-semibold text-[#f3d87d] hover:underline"
                          >
                            Ver {paidBills.length} {paidBills.length === 1 ? "despesa paga" : "despesas pagas"}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ) : displayedBills
                .slice()
                .sort((a, b) => {
                  const dayA = (a.isRecurring ? a.dueDay : new Date(a.dueDate!).getUTCDate()) ?? 31;
                  const dayB = (b.isRecurring ? b.dueDay : new Date(b.dueDate!).getUTCDate()) ?? 31;
                  return dayA - dayB;
                })
                .map((bill, index) => {
                  const billStatus = getBillStatus(bill);
                  return (
                    <tr 
                      key={bill.id} 
                      className="hover:bg-primary/[0.02] transition-colors group/row" 
                      data-testid={`bill-row-${bill.id}`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          {(() => {
                            const cat = categories.find((c) => c.id === bill.categoryId);
                            const catColor = cat?.color || "#d4af37";
                            return (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div
                                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border border-white/10 shadow-sm"
                                      style={{ backgroundColor: `${catColor}22`, color: catColor }}
                                      title={cat?.name || "Sem categoria"}
                                    >
                                      <CategoryIcon icon={cat?.icon} name={cat?.name} size={15} />
                                    </div>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p className="text-xs font-semibold">{cat?.name || "Sem categoria"}</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            );
                          })()}
                          <div className="max-w-[140px] xl:max-w-[200px]">
                            <div className="flex items-center gap-2 flex-wrap mb-0.5">
                              <p className="font-bold text-sm text-foreground truncate">{bill.name}</p>
                              {bill.isCreditCard && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedCardBill(bill)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors whitespace-nowrap ${
                                    bill.cardType === "benefit"
                                      ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-300 hover:bg-emerald-500/30"
                                      : "bg-[#d4af37]/20 border-[#d4af37]/45 text-[#f3d87d] hover:bg-[#d4af37]/35"
                                  }`}
                                >
                                  <CreditCard className="w-3 h-3" />
                                  {bill.cardType === "benefit"
                                    ? `VR • Saldo ${formatCurrency((bill as any).remainingBalance ?? 0)}`
                                    : `Fatura (${(bill as any).cardItemsCount ?? 0})`}
                                </button>
                              )}
                              {(() => {
                                const inst = getInstallmentProgress(bill, bills);
                                if (!inst) return null;
                                return (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3d87d] whitespace-nowrap">
                                    Parcela {inst.current} de {inst.total}
                                  </span>
                                );
                              })()}
                            </div>
                            {(() => {
                              const inst = getInstallmentProgress(bill, bills);
                              if (inst) {
                                return (
                                  <p className="text-[11px] text-purple-200/75 tabular-nums">
                                    {inst.remainingCount === 0
                                      ? `${inst.total}/${inst.total} pagas • Quitado ✓`
                                      : `${inst.paidCount}/${inst.total} pagas • Falta ${inst.remainingCount}x (${formatCurrency(inst.remainingAmount)})`}
                                  </p>
                                );
                              }
                              return (
                                <p className="text-[11px] text-muted-foreground line-clamp-1">
                                  {bill.description || 'Sem descrição'}
                                </p>
                              );
                            })()}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-foreground mb-0.5 flex items-center gap-1">
                            <Calendar size={11} className="text-primary" />
                            {formatDueDate(bill)}
                          </span>
                          <span className={`text-[10px] font-extrabold uppercase tracking-tight ${billStatus.status === 'Atrasado' ? 'text-destructive' : billStatus.status === 'Pendente' ? 'text-warning' : 'text-muted-foreground'}`}>
                            {billStatus.daysText}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <span className="font-black text-sm text-foreground tabular-nums">
                          {formatCurrency(bill.amount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-2 text-center">
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="flex justify-center cursor-help" title={billStatus.status}>
                                <div 
                                  className={`w-2.5 h-2.5 rounded-full shadow-sm ring-2 ring-white/20 ${
                                    billStatus.status === 'Pago' ? 'bg-emerald-500' : 
                                    billStatus.status === 'Atrasado' ? 'bg-rose-500' : 'bg-amber-500'
                                  }`} 
                                />
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p className="text-[10px] font-black uppercase tracking-widest">{billStatus.status}</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {bill.isCreditCard && (
                            <ExpandButton
                              size="sm"
                              variant="gold"
                              onClick={() => setSelectedCardBill(bill)}
                              icon={<CreditCard size={13} />}
                              label={bill.cardType === "benefit" ? "Extrato" : "Fatura"}
                            />
                          )}
                          {!bill.isPaid && !(bill.isCreditCard && bill.cardType === "benefit") && (
                            <ExpandButton
                              size="sm"
                              variant="success"
                              onClick={() => handlePaymentClick(bill)}
                              icon={<DollarSign size={14} strokeWidth={2.5} />}
                              label="Pagar"
                              data-testid={`button-mark-paid-${bill.id}`}
                            />
                          )}
                          <ExpandButton
                            size="sm"
                            variant="glass"
                            onClick={() => handleEditClick(bill)}
                            icon={<Edit size={13} />}
                            label="Editar"
                            data-testid={`button-edit-${bill.id}`}
                          />
                          <ExpandButton
                            size="sm"
                            variant="danger"
                            onClick={() => handleDeleteClick(bill)}
                            icon={<Trash2 size={13} />}
                            label="Excluir"
                            data-testid={`button-delete-${bill.id}`}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Pagamento */}
      <Dialog open={isPaymentModalOpen} onOpenChange={setIsPaymentModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Check className="text-green-600" size={20} />
              Registrar Pagamento
            </DialogTitle>
            <DialogDescription>
              Registre o pagamento da conta "{selectedBill?.name}" informando a data e meio de pagamento.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="payment-date">Data do Pagamento</Label>
              <Input
                id="payment-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                data-testid="payment-date-input"
              />
            </div>

            <div>
              <Label htmlFor="payment-method">Meio de Pagamento</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger data-testid="payment-method-select">
                  <SelectValue placeholder="Selecione o meio de pagamento" />
                </SelectTrigger>
                <SelectContent>
                  {getPaymentMethods().map((method) => (
                    <SelectItem key={method.value} value={method.value}>
                      {method.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(paymentMethod === "benefit_card" && benefitCards.length > 0) ||
            (paymentMethod === "credit_card" && creditCards.length > 0) ? (
              <div>
                <Label>
                  {paymentMethod === "benefit_card" ? "Qual Vale / Benefício (VR)?" : "Qual Cartão de Crédito?"}
                </Label>
                <Select value={selectedBenefitCardId} onValueChange={setSelectedBenefitCardId}>
                  <SelectTrigger>
                    <SelectValue placeholder={paymentMethod === "benefit_card" ? "Selecione o cartão VR" : "Selecione o cartão de crédito"} />
                  </SelectTrigger>
                  <SelectContent>
                    {(paymentMethod === "benefit_card" ? benefitCards : creditCards).map((card) => (
                      <SelectItem key={card.id} value={String(card.id)}>
                        {paymentMethod === "benefit_card"
                          ? `🍽️ ${card.name} (Saldo: ${formatCurrency((card as any).remainingBalance ?? card.amount)})`
                          : `💳 ${card.name} (vence dia ${card.dueDay || 10})`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="payment-method-name">Nome/Identificação (opcional)</Label>
                <Input
                  id="payment-method-name"
                  type="text"
                  list="dashboard-payment-sources-list"
                  value={paymentMethodName}
                  onChange={(e) => setPaymentMethodName(e.target.value)}
                  placeholder="Ex: Itaú Dani, Nubank Kelly, Conta Banco X"
                  data-testid="payment-method-name-input"
                />
                <datalist id="dashboard-payment-sources-list">
                  {frequentPaymentSources.map((src) => (
                    <option key={src} value={src} />
                  ))}
                </datalist>
                {frequentPaymentSources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] uppercase tracking-wider text-purple-200/60 font-semibold mr-0.5">
                      Frequentes:
                    </span>
                    {frequentPaymentSources.map((src) => {
                      const active = paymentMethodName.trim().toLowerCase() === src.toLowerCase();
                      return (
                        <span
                          key={src}
                          className={`inline-flex items-center gap-1 rounded-full text-[11px] font-medium px-2.5 py-0.5 border transition-colors ${
                            active
                              ? "bg-[#d4af37]/25 border-[#d4af37] text-[#f3dc88]"
                              : "bg-purple-950/60 border-[#d4af37]/25 text-purple-100/85 hover:border-[#d4af37]/60 hover:text-white"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setPaymentMethodName(src)}
                            title={`Usar "${src}"`}
                            className="cursor-pointer"
                          >
                            {src}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              removeFrequentValue("paymentSources", src);
                              setSuggestionsTick((t) => t + 1);
                            }}
                            title={`Remover sugestão "${src}"`}
                            className="text-purple-300/50 hover:text-rose-400 ml-0.5 leading-none"
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {selectedBill && (
              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Resumo do Pagamento:</p>
                <div className="flex justify-between items-center">
                  <span className="font-medium">{selectedBill.name}</span>
                  <span className="font-semibold text-lg">{formatCurrency(selectedBill.amount)}</span>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPaymentModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handlePaymentSubmit}
              disabled={!paymentDate || !paymentMethod || markAsPaidMutation.isPending}
              className="flex items-center gap-2"
              data-testid="confirm-payment-button"
            >
              {markAsPaidMutation.isPending ? "Registrando..." : (
                <>
                  <Check size={16} />
                  Confirmar Pagamento
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Edição */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit className="text-blue-600" size={20} />
              Editar Conta
            </DialogTitle>
            <DialogDescription>
              Edite as informações da conta "{selectedBill?.name}".
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-amount">Valor</Label>
              <div className="relative group">
                <MoneyInput
                  id="edit-amount"
                  value={editAmount}
                  onChange={setEditAmount}
                  placeholder="0,00"
                  className="pl-10 h-12 bg-white border-gray-200 focus:border-blue-500 text-lg font-semibold"
                  data-testid="edit-amount-input"
                />
              </div>
            </div>

            {selectedBill && (
              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Informações da Conta:</p>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Nome:</span>
                    <span className="font-medium">{selectedBill.name}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Vencimento:</span>
                    <span className="font-medium">Dia {selectedBill.dueDay}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Valor atual:</span>
                    <span className="font-medium">{formatCurrency(selectedBill.amount)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handleEditSubmit}
              disabled={!editAmount || updateBillMutation.isPending}
              className="flex items-center gap-2"
              data-testid="confirm-edit-button"
            >
              {updateBillMutation.isPending ? "Salvando..." : (
                <>
                  <Edit size={16} />
                  Salvar Alterações
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmação para Desmarcar como Pago */}
      <Dialog open={isUnpayConfirmModalOpen} onOpenChange={setIsUnpayConfirmModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit className="text-amber-600" size={20} />
              Conta Paga
            </DialogTitle>
            <DialogDescription>
              A conta "{selectedBill?.name}" está marcada como paga. Para editá-la, é necessário desmarcá-la como paga.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-amber-100 dark:bg-amber-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                  <i className="fas fa-exclamation-triangle text-amber-600 dark:text-amber-400 text-sm"></i>
                </div>
                <div>
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-200 mb-1">
                    Atenção
                  </p>
                  <p className="text-sm text-amber-700 dark:text-amber-300">
                    Ao confirmar, a conta voltará para o status pendente e você poderá editá-la normalmente.
                  </p>
                </div>
              </div>
            </div>

            {selectedBill && (
              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Informações da Conta:</p>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Nome:</span>
                    <span className="font-medium">{selectedBill.name}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Valor:</span>
                    <span className="font-medium">{formatCurrency(selectedBill.amount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Status:</span>
                    <Badge variant="default" className="bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300">
                      Pago
                    </Badge>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsUnpayConfirmModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handleUnpayConfirm}
              disabled={markAsUnpaidMutation.isPending}
              className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white"
              data-testid="confirm-unpay-button"
            >
              {markAsUnpaidMutation.isPending ? "Processando..." : (
                <>
                  <Edit size={16} />
                  Sim, Desmarcar e Editar
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmação de Exclusão */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="text-red-600" size={20} />
              Excluir Conta
            </DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir a conta "{selectedBill?.name}"?
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                  <i className="fas fa-exclamation-triangle text-red-600 dark:text-red-400 text-sm"></i>
                </div>
                <div>
                  <p className="text-sm font-medium text-red-800 dark:text-red-200 mb-1">
                    Atenção
                  </p>
                  <p className="text-sm text-red-700 dark:text-red-300">
                    Esta operação não poderá ser desfeita. A conta será removida permanentemente do sistema.
                  </p>
                </div>
              </div>
            </div>

            {selectedBill && (
              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Informações da Conta:</p>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Nome:</span>
                    <span className="font-medium">{selectedBill.name}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Valor:</span>
                    <span className="font-medium">{formatCurrency(selectedBill.amount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Vencimento:</span>
                    <span className="font-medium">Dia {selectedBill.dueDay}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setIsDeleteModalOpen(false)}>
              Cancelar
            </Button>
            {selectedBill?.isCreditCard && selectedBill?.cardType !== "benefit" && (
              <Button
                onClick={async () => {
                  try {
                    const m = selectedDate.getMonth();
                    const y = selectedDate.getFullYear();
                    const res = await apiRequest("DELETE", `/api/bills/${selectedBill.id}/card-items?month=${m}&year=${y}`);
                    const data = await res.json();
                    queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
                    queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
                    setIsDeleteModalOpen(false);
                    setSelectedBill(null);
                    toast({
                      title: "Fatura deste mês limpa!",
                      description: `${data.deletedCount ?? 0} lançamento(s) removidos deste mês. O cartão e as parcelas dos próximos meses continuam intactos.`,
                    });
                  } catch {
                    toast({ title: "Erro ao limpar fatura do mês", variant: "destructive" });
                  }
                }}
                className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40"
              >
                Limpar só este mês
              </Button>
            )}
            {selectedBill?.isCreditCard && selectedBill?.cardType === "benefit" && (
              <Button
                onClick={async () => {
                  try {
                    const ymKey = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}`;
                    await apiRequest("PATCH", `/api/bills/${selectedBill.id}`, { overrideMonth: ymKey, overrideAmount: 0 });
                    queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
                    queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
                    setIsDeleteModalOpen(false);
                    setSelectedBill(null);
                    toast({
                      title: "VR removido apenas deste mês!",
                      description: "Os outros meses e lançamentos continuam intactos.",
                    });
                  } catch {
                    toast({ title: "Erro ao remover VR do mês", variant: "destructive" });
                  }
                }}
                className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40"
              >
                Remover só este mês
              </Button>
            )}
            <Button
              onClick={handleDeleteConfirm}
              disabled={deleteBillMutation.isPending}
              variant="destructive"
              className="flex items-center gap-2"
              data-testid="confirm-delete-button"
            >
              {deleteBillMutation.isPending ? "Excluindo..." : (
                <>
                  <Trash2 size={16} />
                  {selectedBill?.isCreditCard ? "Excluir cartão (todos os meses)" : "Sim, Excluir"}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <CreditCardStatementModal
        isOpen={Boolean(selectedCardBill)}
        onClose={() => setSelectedCardBill(null)}
        cardBill={selectedCardBill}
        categories={categories}
        month={selectedDate.getMonth()}
        year={selectedDate.getFullYear()}
      />
    </>
  );
}
