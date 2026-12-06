import { useState } from "react";
import { format } from "date-fns";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency, getInstallmentProgress } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Search, Plus, Grid3X3, List, Edit, Calendar, CreditCard, Clock, CheckCircle, AlertCircle, Building, Zap, Wifi, Car, Phone, Utensils, GraduationCap, Heart, Gamepad2, Home, Wrench, Trash2, X, ChevronLeft, ChevronRight, DollarSign, FileUp } from "lucide-react";
import AddBillModal from "@/components/modals/AddBillModal";
import CreditCardStatementModal from "@/components/modals/CreditCardStatementModal";
import ImportInvoiceModal from "@/components/modals/ImportInvoiceModal";
import { CategoryIcon } from "@/components/ui/category-icon";
import { ExpandButton } from "@/components/ui/expand-button";
import { apiRequest } from "@/lib/queryClient";
import { getFrequentValues, saveFrequentValue, removeFrequentValue } from "@/lib/recentSuggestions";
import { getBenefitDepositForMonth } from "@shared/schema";

export default function ContasPage() {
  const [selectedBill, setSelectedBill] = useState<any>(null);
  const [selectedCardBill, setSelectedCardBill] = useState<any>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importDefaultCardId, setImportDefaultCardId] = useState<number | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isUnpayConfirmModalOpen, setIsUnpayConfirmModalOpen] = useState(false);
  const [paymentDate, setPaymentDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentSource, setPaymentSource] = useState("");
  const [selectedBenefitCardId, setSelectedBenefitCardId] = useState("");
  const [suggestionsTick, setSuggestionsTick] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "cartao" | "fixa" | "parcelada" | "avulsa">("all");
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth().toString());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  const [viewMode, setViewMode] = useState<"cards" | "list">("cards");
  const [shouldOpenEditAfterUnpay, setShouldOpenEditAfterUnpay] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Generate years list (current year - 2 to current year + 2)
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => (currentYear - 2 + i).toString());

  const months = [
    { value: "0", label: "Janeiro" },
    { value: "1", label: "Fevereiro" },
    { value: "2", label: "Março" },
    { value: "3", label: "Abril" },
    { value: "4", label: "Maio" },
    { value: "5", label: "Junho" },
    { value: "6", label: "Julho" },
    { value: "7", label: "Agosto" },
    { value: "8", label: "Setembro" },
    { value: "9", label: "Outubro" },
    { value: "10", label: "Novembro" },
    { value: "11", label: "Dezembro" },
  ];

  const userId = "default-user-id"; // Em produção, vem do sistema de autenticação

  const { data: bills = [] } = useQuery({
    queryKey: ["/api/bills", selectedMonth, selectedYear],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/bills?month=${selectedMonth}&year=${selectedYear}`);
      return res.json();
    },
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["/api/categories"],
  });

  const updateBillMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      return apiRequest("PATCH", `/api/bills/${id}`, data);
    },
    onMutate: async ({ id, data }) => {
      const billsQueryKey = ["/api/bills", selectedMonth, selectedYear];
      await queryClient.cancelQueries({ queryKey: billsQueryKey });
      const previousBills = queryClient.getQueryData<any[]>(billsQueryKey);
      if (Array.isArray(previousBills)) {
        queryClient.setQueryData(
          billsQueryKey,
          previousBills.map((b) => (String(b.id) === String(id) ? { ...b, ...data } : b))
        );
      }
      return { previousBills, billsQueryKey };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });

      if (shouldOpenEditAfterUnpay) {
        setShouldOpenEditAfterUnpay(false);
        setIsAddModalOpen(true);
        toast({
          title: "Pagamento desfeito",
          description: "A conta voltou para o status pendente e você pode editá-la agora.",
        });
      } else {
        toast({
          title: "Conta atualizada",
          description: "A conta foi atualizada com sucesso!",
        });
      }
    },
    onError: (_err, _vars, context) => {
      if (context?.previousBills) {
        queryClient.setQueryData(context.billsQueryKey || ["/api/bills"], context.previousBills);
      }
      toast({
        title: "Erro",
        description: "Erro ao atualizar a conta. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  const deleteBillMutation = useMutation({
    mutationFn: async (billId: string) => {
      return apiRequest("DELETE", `/api/bills/${billId}`);
    },
    onMutate: async (billId) => {
      await queryClient.cancelQueries({ queryKey: ["/api/bills"] });
      const previousBills = queryClient.getQueryData<any[]>(["/api/bills"]);
      if (Array.isArray(previousBills)) {
        queryClient.setQueryData(
          ["/api/bills"],
          previousBills.filter((b) => String(b.id) !== String(billId))
        );
      }
      return { previousBills };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      setIsDeleteModalOpen(false);
      setSelectedBill(null);
      toast({
        title: "Conta excluída",
        description: "A conta foi removida permanentemente do sistema.",
      });
    },
    onError: (_err, _vars, context) => {
      if (context?.previousBills) {
        queryClient.setQueryData(context.billsQueryKey || ["/api/bills"], context.previousBills);
      }
      toast({
        title: "Erro",
        description: "Erro ao excluir conta. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  const normalizeSearch = (val: string) =>
    val.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const filteredBills = Array.isArray(bills) ? bills.filter((bill: any) => {
    // Compras filhas de cartão aparecem dentro do modal da fatura do cartão-pai
    if (bill.parentBillId) return false;

    const q = normalizeSearch(searchTerm.trim());
    if (q) {
      const catName = Array.isArray(categories)
        ? (categories.find((c: any) => String(c.id) === String(bill.categoryId))?.name || "")
        : "";
      const billTypeLabel = bill.isCreditCard
        ? "cartao de credito"
        : (bill.isInstallment || (bill.totalInstallments && bill.totalInstallments > 1))
          ? "parcelada"
          : bill.isRecurring
            ? "fixa recorrente"
            : "avulsa unica";

      const haystack = normalizeSearch(`${bill.name} ${bill.description || ""} ${catName} ${billTypeLabel}`);
      if (!haystack.includes(q)) return false;
    }

    if (bill.isRecurring || bill.isCreditCard) return true;

    if (bill.dueDate) {
      const [yearStr, monthStr] = String(bill.dueDate).split('T')[0].split('-');
      const billYear = parseInt(yearStr);
      const billMonth = parseInt(monthStr) - 1;
      return billMonth === parseInt(selectedMonth) && billYear === parseInt(selectedYear);
    }
    return false;
  }) : [];

  const allBillsWithType = filteredBills.map((bill: any) => {
    if (bill.isCreditCard) {
      const monthItems = (Array.isArray(bills) ? bills : []).filter((item: any) => {
        if (item.parentBillId !== bill.id || !item.dueDate) return false;
        const [yearStr, monthStr] = String(item.dueDate).split('T')[0].split('-');
        return parseInt(monthStr) - 1 === parseInt(selectedMonth) && parseInt(yearStr) === parseInt(selectedYear);
      });
      const statementTotal = monthItems.reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0);
      if (bill.cardType === 'benefit') {
        const deposited = getBenefitDepositForMonth(bill, parseInt(selectedMonth), parseInt(selectedYear));
        return {
          ...bill,
          amount: statementTotal.toFixed(2),
          depositedAmount: deposited,
          remainingBalance: Math.max(0, deposited - statementTotal),
          isPaid: true,
          cardItemsCount: monthItems.length,
          billType: 'cartao',
        };
      }
      return {
        ...bill,
        amount: statementTotal.toFixed(2),
        isPaid: statementTotal <= 0 ? true : bill.isPaid,
        isZeroInvoice: statementTotal <= 0,
        cardItemsCount: monthItems.length,
        billType: 'cartao',
      };
    }

    return {
      ...bill,
      billType: (bill.isInstallment || (bill.totalInstallments && bill.totalInstallments > 1))
        ? 'parcelada'
        : bill.isRecurring
          ? 'fixa'
          : 'avulsa'
    };
  });

  // Na aba "Todas", ocultar cartões de crédito com fatura zerada e VRs removidos/zerados no mês (ficam acessíveis na aba "Cartões")
  const visibleBills = typeFilter === "all"
    ? allBillsWithType.filter((b: any) => {
        if (b.isCreditCard && b.cardType !== "benefit" && Number(b.amount || 0) <= 0) return false;
        if (b.isCreditCard && b.cardType === "benefit" && Number(b.depositedAmount || 0) <= 0 && Number(b.amount || 0) <= 0) return false;
        return true;
      })
    : allBillsWithType.filter((b: any) => b.billType === typeFilter);

  const monthTotalAmount = allBillsWithType.reduce((sum: number, b: any) => sum + Number(b.amount || 0), 0);
  const monthPaidBills = allBillsWithType.filter((b: any) => b.isPaid);
  const monthPaidAmount = monthPaidBills.reduce((sum: number, b: any) => sum + Number(b.amount || 0), 0);
  const monthRemainingAmount = Math.max(0, monthTotalAmount - monthPaidAmount);
  const monthRemainingCount = allBillsWithType.filter((b: any) => !b.isPaid && !b.isZeroInvoice).length;
  const monthPaidPercent = monthTotalAmount > 0 ? Math.round((monthPaidAmount / monthTotalAmount) * 100) : 0;

  const getBillTypeInfo = (type: string) => {
    switch (type) {
      case 'cartao':
        return { label: '💳 Cartão', color: 'bg-[#d4af37]/20 text-[#f3dc88] border border-[#d4af37]/40', icon: CreditCard };
      case 'fixa':
        return { label: 'Fixa', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400', icon: CreditCard };
      case 'parcelada':
        return { label: 'Parcelada', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/20 dark:text-purple-400', icon: Clock };
      case 'avulsa':
        return { label: 'Avulsa', color: 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400', icon: CheckCircle };
      default:
        return { label: 'Única', color: 'bg-gray-100 text-gray-800 dark:bg-gray-900/20 dark:text-gray-400', icon: AlertCircle };
    }
  };

  const getCategoryInfo = (categoryId: string) => {
    if (!categories || !Array.isArray(categories)) return { name: "Outros", color: "#6B7280", icon: "fas fa-tag" };
    return categories.find((cat: any) => String(cat.id) === String(categoryId)) || { name: "Outros", color: "#6B7280", icon: "fas fa-tag" };
  };

  const getSpecificIcon = (billName: string) => {
    const name = billName ? billName.toLowerCase() : "";
    if (name.includes('apartamento') || name.includes('aluguel') || name.includes('condomínio')) return Building;
    if (name.includes('cpfl') || name.includes('energia') || name.includes('enel') || name.includes('light')) return Zap;
    if (name.includes('internet') || name.includes('vivo') || name.includes('claro') || name.includes('tim') || name.includes('oi')) return Wifi;
    if (name.includes('telefone') || name.includes('celular')) return Phone;
    if (name.includes('carro') || name.includes('moto') || name.includes('ipva') || name.includes('seguro auto')) return Car;
    if (name.includes('supermercado') || name.includes('alimentação') || name.includes('comida')) return Utensils;
    if (name.includes('cartão') && (name.includes('crédito') || name.includes('débito'))) return CreditCard;
    if (name.includes('escola') || name.includes('curso') || name.includes('faculdade') || name.includes('educação')) return GraduationCap;
    if (name.includes('plano') && name.includes('saúde') || name.includes('médico') || name.includes('hospital')) return Heart;
    if (name.includes('netflix') || name.includes('spotify') || name.includes('steam') || name.includes('jogo')) return Gamepad2;
    if (name.includes('água') || name.includes('gás') || name.includes('limpeza') || name.includes('manutenção')) return Wrench;
    return Home;
  };

  const handleEditAmount = (bill: any) => {
    setSelectedBill(bill);
    setIsAddModalOpen(true);
  };

  const handleTogglePayment = (checked: boolean, bill: any) => {
    if (checked) {
      setSelectedBill(bill);
      setPaymentDate(new Date().toISOString().split('T')[0]);
      setIsPaymentModalOpen(true);
    } else {
      setSelectedBill(bill);
      setIsUnpayConfirmModalOpen(true);
    }
  };

  const handleUnpayConfirm = () => {
    if (selectedBill) {
      setShouldOpenEditAfterUnpay(true);
      updateBillMutation.mutate({
        id: selectedBill.id,
        data: {
          isPaid: false,
          paymentDate: null,
          paymentMethod: null,
          paymentSource: null
        }
      });
      setIsUnpayConfirmModalOpen(false);
    }
  };

  const benefitCards = Array.isArray(bills)
    ? bills.filter((b: any) => b.isCreditCard && b.cardType === "benefit")
    : [];
  const creditCards = Array.isArray(bills)
    ? bills.filter((b: any) => b.isCreditCard && b.cardType !== "benefit")
    : [];
  const frequentPaymentSources = getFrequentValues(
    "paymentSources",
    Array.isArray(bills) ? bills.map((b: any) => b.paymentSource) : [],
    8
  );
  void suggestionsTick;

  const handleSavePayment = () => {
    if (selectedBill && paymentDate && paymentMethod) {
      const payload: Record<string, any> = {
        isPaid: true,
        paymentDate,
        paymentMethod,
        paymentSource: paymentSource.trim() || undefined,
      };
      if ((paymentMethod === "benefit_card" || paymentMethod === "credit") && selectedBenefitCardId) {
        const chosenCard = [...benefitCards, ...creditCards].find((c: any) => String(c.id) === selectedBenefitCardId);
        if (chosenCard) {
          payload.paymentSource = chosenCard.name;
          if (!selectedBill.isRecurring) {
            payload.parentBillId = chosenCard.id;
          }
        }
      } else if (paymentSource.trim()) {
        saveFrequentValue("paymentSources", paymentSource.trim());
        setSuggestionsTick((t) => t + 1);
      }
      updateBillMutation.mutate({
        id: selectedBill.id,
        data: payload,
      });
      setIsPaymentModalOpen(false);
      setSelectedBill(null);
      setPaymentDate("");
      setPaymentMethod("");
      setPaymentSource("");
      setSelectedBenefitCardId("");
    }
  };

  const handleDeleteClick = (bill: any) => {
    setSelectedBill(bill);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteConfirm = () => {
    if (selectedBill) {
      deleteBillMutation.mutate(selectedBill.id);
    }
  };

  const BillCard = ({ bill }: { bill: any }) => {
    const category = getCategoryInfo(bill.categoryId);
    const typeInfo = getBillTypeInfo(bill.billType);
    const TypeIcon = typeInfo.icon;
    const dueDateDisplay = bill.dueDate
      ? (() => {
        const [year, month, day] = String(bill.dueDate).split('T')[0].split('-');
        return `${day}/${month}/${year}`;
      })()
      : `Dia ${bill.dueDay}`;

    if (viewMode === "list") {
      return (
        <div className="flex items-center justify-between p-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors duration-200" data-testid={`bill-${bill.id}`}>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-white" style={{ backgroundColor: category.color }}>
              {(() => {
                const SpecificIcon = getSpecificIcon(bill.name);
                return <SpecificIcon className="w-5 h-5 text-white" />;
              })()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-medium text-gray-900 dark:text-white">{bill.name}</span>
                <Badge className={`${typeInfo.color} text-xs`}>
                  {typeInfo.label}
                </Badge>
                {bill.isPaid && (
                  <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300">
                    ✓ Pago
                  </Badge>
                )}
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">{bill.description}</p>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            <div className="text-right">
              <div className="font-semibold text-gray-900 dark:text-white">{formatCurrency(bill.amount)}</div>
              <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
                <Calendar size={10} /> {dueDateDisplay}
              </div>
            </div>
            <div className="flex items-center space-x-3">
              <ExpandButton
                size="sm"
                variant="glass"
                onClick={() => handleEditAmount(bill)}
                icon={<Edit size={14} />}
                label="Editar"
                data-testid={`edit-${bill.id}`}
              />
              <ExpandButton
                size="sm"
                variant="danger"
                onClick={() => handleDeleteClick(bill)}
                icon={<Trash2 size={14} />}
                label="Excluir"
                data-testid={`delete-${bill.id}`}
              />
              {!bill.isPaid && !bill.isZeroInvoice && !(bill.isCreditCard && bill.cardType === 'benefit') && (
                <ExpandButton
                  size="sm"
                  variant="success"
                  onClick={() => handleTogglePayment(true, bill)}
                  icon={<DollarSign size={14} strokeWidth={2.5} />}
                  label="Pagar"
                  data-testid={`toggle-${bill.id}`}
                />
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <Card className={`group relative overflow-hidden transition-all duration-300 hover:shadow-xl hover:-translate-y-1 ${bill.isPaid
        ? 'bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950/50 dark:to-emerald-950/50 border-green-200 dark:border-green-800'
        : 'bg-gradient-to-br from-white to-gray-50/50 dark:from-gray-800 dark:to-gray-850 border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-600'
        }`} data-testid={`bill-card-${bill.id}`}>

        {bill.isPaid && (
          <div className="absolute top-0 right-0 w-0 h-0 border-l-[40px] border-l-transparent border-t-[40px] border-t-green-500">
            <CheckCircle className="absolute -top-8 -right-1 w-4 h-4 text-white drop-shadow-sm" />
          </div>
        )}

        <CardHeader className="pb-4">
          <div className={`absolute inset-x-0 top-0 h-20 opacity-60 ${bill.isPaid
            ? 'bg-gradient-to-r from-green-100 to-emerald-100 dark:from-green-900/30 dark:to-emerald-900/30'
            : 'bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20'
            }`}></div>

          <div className="relative z-10 flex items-start justify-between">
            <div className="flex items-start space-x-4">
              <div className="relative group-hover:scale-105 transition-transform duration-200">
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg group-hover:shadow-xl transition-shadow duration-300"
                  style={{
                    background: `linear-gradient(135deg, ${category.color}, ${category.color}dd)`,
                    boxShadow: `0 4px 12px ${category.color}40`
                  }}
                >
                  {(() => {
                    const SpecificIcon = getSpecificIcon(bill.name);
                    return <SpecificIcon className="w-8 h-8 text-white drop-shadow-sm" />;
                  })()}
                </div>

                <div className="absolute -bottom-2 -right-2 group-hover:scale-110 transition-transform duration-200">
                  <div className="p-2 bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-white dark:border-gray-700">
                    <TypeIcon className={`w-4 h-4 ${bill.billType === 'fixa' ? 'text-blue-600' :
                      bill.billType === 'parcelada' ? 'text-purple-600' : 'text-green-600'
                      }`} />
                  </div>
                </div>
              </div>

              <div className="flex-1 pt-1">
                <CardTitle className={`text-xl font-bold mb-1 transition-colors ${bill.isPaid
                  ? 'text-green-900 dark:text-green-100'
                  : 'text-gray-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-300'
                  }`}>
                  {bill.name}
                </CardTitle>
                <CardDescription className={`text-sm leading-relaxed ${bill.isPaid
                  ? 'text-green-700 dark:text-green-300'
                  : 'text-gray-600 dark:text-gray-400'
                  }`}>
                  {bill.description}
                </CardDescription>
              </div>
            </div>

            <div className="text-right">
              <div className={`text-xl font-extrabold mb-1 tabular-nums ${bill.isPaid
                ? 'text-emerald-400'
                : 'text-white'
                }`}>
                {formatCurrency(bill.amount)}
              </div>
              {(() => {
                const inst = getInstallmentProgress(bill, Array.isArray(bills) ? bills : []);
                if (!inst) return null;
                return (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3d87d] text-[11px] font-bold">
                    <span>Parcela {inst.current} de {inst.total}</span>
                  </div>
                );
              })()}
            </div>
          </div>
        </CardHeader>

        <CardContent className="relative z-10">
          {(() => {
            const inst = getInstallmentProgress(bill, Array.isArray(bills) ? bills : []);
            if (!inst) return null;
            return (
              <div className="mb-4 rounded-xl bg-[#120724]/80 border border-[#d4af37]/25 px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-purple-200/90">
                    {inst.paidCount} de {inst.total} pagas
                  </span>
                  {inst.remainingCount === 0 ? (
                    <span className="text-emerald-400 font-bold">Parcelamento quitado ✓</span>
                  ) : (
                    <span className="text-[#f3d87d] font-bold tabular-nums">
                      Falta pagar: {inst.remainingCount}x ({formatCurrency(inst.remainingAmount)})
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full rounded-full bg-purple-950/90 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-emerald-400 transition-all duration-500"
                    style={{ width: `${inst.percentPaid}%` }}
                  />
                </div>
              </div>
            );
          })()}
          {bill.isCreditCard && bill.cardType === "benefit" && (() => {
            const dep = Number(bill.depositedAmount || 0);
            const spent = Number(bill.amount || 0);
            const rem = Math.max(0, dep - spent);
            const pct = dep > 0 ? Math.min(100, Math.round((spent / dep) * 100)) : 0;
            return (
              <div className="mb-4 rounded-xl bg-[#120724]/80 border border-emerald-400/30 px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums">
                  <span className="text-purple-200/85">
                    Depositado: <strong className="text-white">{formatCurrency(dep)}</strong>
                  </span>
                  <span className="text-emerald-400 font-bold">
                    Saldo: {formatCurrency(rem)}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-purple-950/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-400" : "bg-emerald-400"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })()}
          <div className="flex items-center justify-between mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={`${typeInfo.color} font-semibold px-3 py-1 shadow-sm`}>
                {typeInfo.label}
              </Badge>

              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge
                      variant="outline"
                      className="backdrop-blur-sm border border-[#d4af37]/30 font-medium px-2.5 py-1 cursor-help flex items-center gap-1.5 transition-colors"
                      style={{ backgroundColor: `${category.color || '#d4af37'}22`, color: category.color || '#f3dc88' }}
                    >
                      <CategoryIcon icon={category.icon} name={category.name} size={14} />
                      <span className="text-[11px] text-purple-100/90">{category.name}</span>
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{category.name}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>

              <div className={`text-xs font-medium px-3 py-1 rounded-full flex items-center gap-1.5 whitespace-nowrap ${bill.isPaid
                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                : 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                }`}>
                <Calendar size={12} className="flex-shrink-0" />
                <span>{dueDateDisplay.startsWith('Dia') ? `Vence ${dueDateDisplay}` : dueDateDisplay}</span>
              </div>

              {bill.isCreditCard && (
                <ExpandButton
                  size="sm"
                  variant={bill.cardType === "benefit" ? "success" : "gold"}
                  onClick={() => setSelectedCardBill(bill)}
                  icon={<CreditCard size={14} />}
                  label={
                    bill.cardType === "benefit"
                      ? `Extrato VR (${bill.cardItemsCount ?? 0})`
                      : `Fatura (${bill.cardItemsCount ?? 0})`
                  }
                />
              )}

              {bill.isRecurring && !bill.isCreditCard && (
                <Badge variant="outline" className="border-orange-300 dark:border-orange-600 text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/30">
                  🔄 Recorrente
                </Badge>
              )}
            </div>
          </div>

          <div className="space-y-4 pt-4 border-t border-gray-100/60 dark:border-gray-700/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-semibold ${bill.isZeroInvoice
                  ? 'text-purple-300/70'
                  : bill.isCreditCard && bill.cardType === 'benefit'
                    ? 'text-emerald-400'
                    : bill.isPaid
                      ? 'text-green-700 dark:text-green-300'
                      : 'text-gray-600 dark:text-gray-400'
                  }`}>
                  {bill.isZeroInvoice
                    ? 'Fatura zerada'
                    : bill.isCreditCard && bill.cardType === 'benefit'
                      ? '✓ Saldo pré-pago'
                      : bill.isPaid
                        ? '✓ Pago'
                        : 'Pendente'}
                </span>

                {bill.isPaid && !bill.isZeroInvoice && bill.paymentDate && (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="text-xs text-muted-foreground bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded cursor-help">
                          {(() => {
                            const [year, month, day] = String(bill.paymentDate).split('T')[0].split('-');
                            return `${day}/${month}/${year}`;
                          })()}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        <div className="space-y-1">
                          <p className="font-semibold text-xs">Detalhes do Pagamento</p>
                          {bill.paymentMethod && (
                            <div className="flex items-center gap-1.5 text-xs">
                              <CreditCard size={12} className="text-blue-500" />
                              <span>
                                {bill.paymentMethod === 'credit_card' ? 'Cartão de Crédito' :
                                  bill.paymentMethod === 'debit_card' ? 'Cartão de Débito' :
                                    bill.paymentMethod === 'pix' ? 'PIX' :
                                      bill.paymentMethod === 'money' ? 'Dinheiro' :
                                        bill.paymentMethod === 'bank_transfer' ? 'Transferência' :
                                          bill.paymentMethod}
                              </span>
                            </div>
                          )}
                          {bill.paymentSource && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span>Origem: {bill.paymentSource}</span>
                            </div>
                          )}
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}
              </div>
              {!bill.isPaid && !bill.isZeroInvoice && !(bill.isCreditCard && bill.cardType === 'benefit') && (
                <ExpandButton
                  size="sm"
                  variant="success"
                  onClick={() => handleTogglePayment(true, bill)}
                  icon={<DollarSign size={14} strokeWidth={2.5} />}
                  label="Pagar"
                  data-testid={`toggle-${bill.id}`}
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-2 flex-wrap pt-1">
              <ExpandButton
                size="sm"
                variant="glass"
                onClick={() => handleEditAmount(bill)}
                icon={<Edit size={14} />}
                label="Ajustar Valor"
                data-testid={`edit-${bill.id}`}
              />

              <ExpandButton
                size="sm"
                variant="danger"
                onClick={() => handleDeleteClick(bill)}
                icon={<Trash2 size={14} />}
                label="Excluir"
                data-testid={`delete-${bill.id}`}
              />
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6 pt-10 lg:pt-0">
        <div className="space-y-1">
          <h1 className="text-3xl font-black text-foreground tracking-tight">Despesas</h1>
          <p className="text-sm text-muted-foreground font-medium">
            Organize suas despesas fixas, parceladas, avulsas e cartões em um só lugar
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <ExpandButton
            onClick={() => {
              setImportDefaultCardId(null);
              setIsImportModalOpen(true);
            }}
            icon={<FileUp size={17} strokeWidth={2.25} />}
            label="Importar Fatura"
            variant="glass"
            data-testid="import-invoice-button"
          />
          <ExpandButton
            onClick={() => setIsAddModalOpen(true)}
            icon={<Plus size={18} strokeWidth={2.75} />}
            label="Nova Despesa"
            variant="gold"
            data-testid="add-bill-button"
          />
        </div>
      </div>

      <div className="flex flex-col gap-6 mb-8">
        {/* Resumo em Tempo Real: Total, Já Pago e Falta Pagar */}
        <div className="glass rounded-3xl p-5 border border-[#d4af37]/35">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-3">
            <div className="rounded-2xl bg-[#120724]/60 border border-purple-300/15 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-purple-200/70">Total do Mês</p>
              <p className="text-xl font-extrabold text-white tabular-nums mt-0.5">{formatCurrency(monthTotalAmount)}</p>
              <p className="text-[11px] text-purple-200/60 mt-0.5">{allBillsWithType.length} {allBillsWithType.length === 1 ? 'conta' : 'contas'}</p>
            </div>
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Já Pago</p>
              <p className="text-xl font-extrabold text-emerald-400 tabular-nums mt-0.5">{formatCurrency(monthPaidAmount)}</p>
              <p className="text-[11px] text-emerald-300/75 mt-0.5">{monthPaidBills.length} {monthPaidBills.length === 1 ? 'paga' : 'pagas'} ({monthPaidPercent}%)</p>
            </div>
            <div className="rounded-2xl bg-[#d4af37]/10 border border-[#d4af37]/40 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#f3d87d]">Falta Pagar</p>
              <p className="text-xl font-extrabold text-[#f3d87d] tabular-nums mt-0.5">{formatCurrency(monthRemainingAmount)}</p>
              <p className="text-[11px] text-[#f3d87d]/80 mt-0.5">
                {monthRemainingCount === 0 ? 'Tudo quitado neste mês ✓' : `${monthRemainingCount} ${monthRemainingCount === 1 ? 'conta pendente' : 'contas pendentes'}`}
              </p>
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-[#0e051d] overflow-hidden border border-purple-300/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-emerald-400 transition-all duration-500"
              style={{ width: `${monthPaidPercent}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
            <div className="glass p-1 rounded-full flex items-center shadow-lg border-white/40 min-w-[240px] justify-between w-full sm:w-auto">
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 rounded-full hover:bg-primary/10 hover:text-primary transition-all ml-0.5"
                onClick={() => {
                  let m = parseInt(selectedMonth) - 1;
                  let y = parseInt(selectedYear);
                  if (m < 0) {
                    m = 11;
                    y--;
                  }
                  setSelectedMonth(m.toString());
                  setSelectedYear(y.toString());
                }}
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>

              <div className="flex-1 flex items-center justify-center gap-2 px-4">
                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger className="h-9 border-0 focus:ring-0 font-black text-xs hover:text-primary transition-colors bg-transparent min-w-[100px] justify-center text-center uppercase tracking-widest">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                    {months.map((m) => (
                      <SelectItem key={m.value} value={m.value} className="font-bold text-xs uppercase tracking-tight">
                        {m.label.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="w-1 h-1 rounded-full bg-border" />

                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger className="h-9 w-[70px] border-0 focus:ring-0 font-black text-xs bg-transparent justify-center hover:text-primary transition-colors tracking-widest">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                    {years.map((year) => (
                      <SelectItem key={year} value={year} className="font-bold text-xs">
                        {year}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 rounded-full hover:bg-primary/10 hover:text-primary transition-all mr-0.5"
                onClick={() => {
                  let m = parseInt(selectedMonth) + 1;
                  let y = parseInt(selectedYear);
                  if (m > 11) {
                    m = 0;
                    y++;
                  }
                  setSelectedMonth(m.toString());
                  setSelectedYear(y.toString());
                }}
              >
                <ChevronRight className="h-5 w-5" />
              </Button>
            </div>



              <div className="relative flex-1 sm:w-64">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" size={14} />
                <Input
                  placeholder="Pesquisar..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-10 pl-9 pr-8 glass rounded-full border-white/40 text-xs font-bold placeholder:font-medium focus-visible:ring-primary/20"
                  data-testid="search-bills"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm("")}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 p-1 glass rounded-full border-white/40 shadow-sm self-end md:self-auto">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setViewMode("cards")}
                title="Visualizar em Cards"
                className={`h-8 w-8 rounded-full p-0 transition-all ${viewMode === "cards" ? 'bg-[#d4af37] text-[#110622] shadow-md' : 'text-muted-foreground hover:bg-white/10'}`}
                data-testid="view-cards"
              >
                <Grid3X3 size={16} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setViewMode("list")}
                title="Visualizar em Lista"
                className={`h-8 w-8 rounded-full p-0 transition-all ${viewMode === "list" ? 'bg-[#d4af37] text-[#110622] shadow-md' : 'text-muted-foreground hover:bg-white/10'}`}
                data-testid="view-list"
              >
                <List size={16} />
              </Button>
            </div>
          </div>
        </div>

        <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden">
        <div className="bg-gradient-to-r from-[#0a2342]/10 to-[#1a3a5f]/10 dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-[#0a2342] dark:text-white uppercase tracking-tight">
                {typeFilter === "cartao"
                  ? "Cartões de Crédito & VR"
                  : typeFilter === "fixa"
                    ? "Despesas Fixas"
                    : typeFilter === "parcelada"
                      ? "Despesas Parceladas"
                      : typeFilter === "avulsa"
                        ? "Despesas Avulsas"
                        : "Todas as Despesas"}
              </h2>
              <p className="text-xs text-muted-foreground font-black uppercase tracking-widest mt-0.5">
                {visibleBills.length} registro{visibleBills.length !== 1 ? "s" : ""} encontrado{visibleBills.length !== 1 ? "s" : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTypeFilter("all")}
                className={`font-black text-[10px] uppercase tracking-wider px-3 py-1.5 rounded-full transition-all border ${
                  typeFilter === "all"
                    ? "bg-white/20 text-white border-white/40 shadow-sm"
                    : "bg-white/5 text-purple-200/70 border-white/10 hover:bg-white/10"
                }`}
              >
                Todas ({allBillsWithType.length})
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter(typeFilter === "cartao" ? "all" : "cartao")}
                className={`font-black text-[10px] uppercase tracking-wider px-3 py-1.5 rounded-full transition-all border ${
                  typeFilter === "cartao"
                    ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] border-[#f3dc88] shadow-sm"
                    : "bg-[#d4af37]/15 text-[#f3dc88] border-[#d4af37]/35 hover:bg-[#d4af37]/25"
                }`}
              >
                💳 Cartões ({allBillsWithType.filter(b => b.billType === 'cartao').length})
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter(typeFilter === "fixa" ? "all" : "fixa")}
                className={`font-black text-[10px] uppercase tracking-wider px-3 py-1.5 rounded-full transition-all border ${
                  typeFilter === "fixa"
                    ? "bg-blue-600 text-white border-blue-400 shadow-sm"
                    : "bg-blue-500/15 text-blue-300 border-blue-400/30 hover:bg-blue-500/25"
                }`}
              >
                Fixas ({allBillsWithType.filter(b => b.billType === 'fixa').length})
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter(typeFilter === "parcelada" ? "all" : "parcelada")}
                className={`font-black text-[10px] uppercase tracking-wider px-3 py-1.5 rounded-full transition-all border ${
                  typeFilter === "parcelada"
                    ? "bg-purple-600 text-white border-purple-400 shadow-sm"
                    : "bg-purple-500/15 text-purple-300 border-purple-400/30 hover:bg-purple-500/25"
                }`}
              >
                Parceladas ({allBillsWithType.filter(b => b.billType === 'parcelada').length})
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter(typeFilter === "avulsa" ? "all" : "avulsa")}
                className={`font-black text-[10px] uppercase tracking-wider px-3 py-1.5 rounded-full transition-all border ${
                  typeFilter === "avulsa"
                    ? "bg-emerald-600 text-white border-emerald-400 shadow-sm"
                    : "bg-emerald-500/15 text-emerald-300 border-emerald-400/30 hover:bg-emerald-500/25"
                }`}
              >
                Avulsas ({allBillsWithType.filter(b => b.billType === 'avulsa').length})
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6 text-foreground">
          <div className={viewMode === "cards" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" : "space-y-3"}>
            {visibleBills.map((bill: any) => (
              <BillCard key={bill.id} bill={bill} />
            ))}

            {visibleBills.length === 0 && (
              <div className="col-span-full flex flex-col items-center justify-center py-20 text-muted-foreground">
                <div className="w-24 h-24 mb-6 rounded-3xl glass flex items-center justify-center border-white/40 shadow-xl">
                  <Search className="w-10 h-10 text-[#0a2342]/40" />
                </div>
                <h3 className="text-xl font-black text-[#0a2342] dark:text-white mb-2 text-center uppercase tracking-tight">
                  Nenhuma conta encontrada
                </h3>
                <p className="text-sm text-muted-foreground mb-8 text-center max-w-md font-medium">
                  Não encontramos registros para os filtros selecionados. Tente ajustar sua pesquisa ou mude o período.
                </p>
                <Button 
                  onClick={() => setIsAddModalOpen(true)} 
                  className="rounded-full bg-[#0a2342] text-white font-black text-[11px] uppercase tracking-widest px-8"
                >
                  Adicionar Nova Conta
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      <Dialog open={isPaymentModalOpen} onOpenChange={setIsPaymentModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar Pagamento</DialogTitle>
            <DialogDescription>
              Informe os detalhes do pagamento de <strong>{selectedBill?.name}</strong>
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
                data-testid="input-payment-date"
              />
            </div>

            <div>
              <Label htmlFor="payment-method">Forma de Pagamento</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger data-testid="select-payment-method">
                  <SelectValue placeholder="Selecione a forma de pagamento" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="benefit_card">🍽️ Vale / Benefício (VR)</SelectItem>
                  <SelectItem value="pix">PIX</SelectItem>
                  <SelectItem value="debit">Cartão de Débito</SelectItem>
                  <SelectItem value="credit">Cartão de Crédito</SelectItem>
                  <SelectItem value="bank_transfer">Transferência Bancária</SelectItem>
                  <SelectItem value="cash">Dinheiro</SelectItem>
                  <SelectItem value="bank_slip">Boleto</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(paymentMethod === "benefit_card" && benefitCards.length > 0) ||
            (paymentMethod === "credit" && creditCards.length > 0) ? (
              <div>
                <Label>
                  {paymentMethod === "benefit_card" ? "Qual Vale / Benefício (VR)?" : "Qual Cartão de Crédito?"}
                </Label>
                <Select value={selectedBenefitCardId} onValueChange={setSelectedBenefitCardId}>
                  <SelectTrigger>
                    <SelectValue placeholder={paymentMethod === "benefit_card" ? "Selecione o cartão VR" : "Selecione o cartão de crédito"} />
                  </SelectTrigger>
                  <SelectContent>
                    {(paymentMethod === "benefit_card" ? benefitCards : creditCards).map((card: any) => (
                      <SelectItem key={card.id} value={String(card.id)}>
                        {paymentMethod === "benefit_card"
                          ? `🍽️ ${card.name}`
                          : `💳 ${card.name} (vence dia ${card.dueDay || 10})`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="payment-source">Origem do Pagamento (opcional)</Label>
                <Input
                  id="payment-source"
                  list="contas-payment-sources-list"
                  placeholder="Ex: Itaú Dani, Nubank Kelly, Conta Corrente..."
                  value={paymentSource}
                  onChange={(e) => setPaymentSource(e.target.value)}
                  data-testid="input-payment-source"
                />
                <datalist id="contas-payment-sources-list">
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
                      const active = paymentSource.trim().toLowerCase() === src.toLowerCase();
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
                            onClick={() => setPaymentSource(src)}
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
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setIsPaymentModalOpen(false);
                setSelectedBill(null);
                setPaymentDate("");
                setPaymentMethod("");
                setPaymentSource("");
              }}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSavePayment}
              disabled={!paymentDate || !paymentMethod || updateBillMutation.isPending}
              data-testid="button-save-payment"
            >
              {updateBillMutation.isPending ? "Salvando..." : "Registrar Pagamento"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isUnpayConfirmModalOpen} onOpenChange={setIsUnpayConfirmModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertCircle className="text-amber-600" size={20} />
              Conta já está paga
            </DialogTitle>
            <DialogDescription>
              A conta "{selectedBill?.name}" está marcada como paga. Para editá-la, é necessário desfazer o pagamento primeiro.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-amber-100 dark:bg-amber-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                  <AlertCircle className="text-amber-600 dark:text-amber-400" size={16} />
                </div>
                <div>
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-200 mb-1">
                    Atenção
                  </p>
                  <p className="text-sm text-amber-700 dark:text-amber-300">
                    Ao confirmar, o pagamento será desfeito e a conta voltará para o status pendente. Você poderá então editá-la normalmente.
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
                    <span className="font-medium text-foreground">{selectedBill.name}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Valor:</span>
                    <span className="font-medium text-foreground">{formatCurrency(selectedBill.amount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Status:</span>
                    <Badge className="bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300">
                      ✓ Pago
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
              disabled={updateBillMutation.isPending}
              className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white"
              data-testid="confirm-unpay-button"
            >
              {updateBillMutation.isPending ? "Processando..." : (
                <>
                  <AlertCircle size={16} />
                  Desfazer Pagamento
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
                  <AlertCircle className="text-red-600 dark:text-red-400 text-sm" size={16} />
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
              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg text-foreground">
                <p className="text-sm text-muted-foreground mb-2">Informações da Conta:</p>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Nome:</span>
                    <span className="font-medium">{selectedBill.name}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Valor:</span>
                    <span className="font-medium">R$ {selectedBill && parseFloat(selectedBill.amount).toFixed(2).replace('.', ',')}</span>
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
            {selectedBill?.isCreditCard && selectedBill?.cardType === "benefit" && (
              <Button
                onClick={() => {
                  const ymKey = `${selectedYear}-${String(parseInt(selectedMonth, 10) + 1).padStart(2, "0")}`;
                  updateBillMutation.mutate({
                    id: selectedBill.id,
                    data: { overrideMonth: ymKey, overrideAmount: 0 },
                  });
                  setIsDeleteModalOpen(false);
                  setSelectedBill(null);
                  toast({
                    title: "VR removido apenas deste mês!",
                    description: `O saldo de ${selectedBill.name} foi zerado só em ${months[parseInt(selectedMonth, 10)]?.label}/${selectedYear}. Os outros meses e lançamentos continuam intactos.`,
                  });
                }}
                disabled={updateBillMutation.isPending}
                className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40"
              >
                Remover só de {months[parseInt(selectedMonth, 10)]?.label}/{selectedYear}
              </Button>
            )}
            {selectedBill?.isCreditCard && selectedBill?.cardType !== "benefit" && (
              <Button
                onClick={async () => {
                  try {
                    const res = await apiRequest(
                      "DELETE",
                      `/api/bills/${selectedBill.id}/card-items?month=${selectedMonth}&year=${selectedYear}`
                    );
                    const data = await res.json();
                    queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
                    queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
                    queryClient.invalidateQueries({ queryKey: [`/api/bills/${selectedBill.id}/card-items`] });
                    setIsDeleteModalOpen(false);
                    setSelectedBill(null);
                    toast({
                      title: `Fatura de ${months[parseInt(selectedMonth, 10)]?.label}/${selectedYear} limpa!`,
                      description: `${data.deletedCount ?? 0} lançamento(s) removidos deste mês. O cartão e as parcelas dos outros meses continuam intactos.`,
                    });
                  } catch {
                    toast({ title: "Erro ao limpar fatura do mês", variant: "destructive" });
                  }
                }}
                className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40"
              >
                Limpar fatura de {months[parseInt(selectedMonth, 10)]?.label}/{selectedYear}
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
                  {selectedBill?.isCreditCard
                    ? "Excluir cartão (todos os meses)"
                    : "Sim, Excluir"}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AddBillModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setSelectedBill(null);
        }}
        categories={Array.isArray(categories) ? categories : []}
        userId={userId}
        billToEdit={selectedBill}
      />

      <CreditCardStatementModal
        isOpen={Boolean(selectedCardBill)}
        onClose={() => setSelectedCardBill(null)}
        cardBill={selectedCardBill}
        categories={Array.isArray(categories) ? categories : []}
        month={parseInt(selectedMonth, 10)}
        year={parseInt(selectedYear, 10)}
        onImportInvoice={(cardId) => {
          setSelectedCardBill(null);
          setImportDefaultCardId(cardId);
          setIsImportModalOpen(true);
        }}
      />

      <ImportInvoiceModal
        isOpen={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
          setImportDefaultCardId(null);
        }}
        bills={Array.isArray(bills) ? bills : []}
        categories={Array.isArray(categories) ? categories : []}
        defaultMonth={parseInt(selectedMonth, 10)}
        defaultYear={parseInt(selectedYear, 10)}
        defaultCardId={importDefaultCardId}
      />
    </div>
  );
}