import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ExpandButton } from "@/components/ui/expand-button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { CategoryIcon } from "@/components/ui/category-icon";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";
import { getBenefitDepositForMonth, type Bill, type Category } from "@shared/schema";
import { CreditCard, Plus, Trash2, Calendar, Loader2, Receipt, Check, Pencil, X, FileUp } from "lucide-react";

interface CreditCardStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  cardBill: Bill | null;
  categories: Category[];
  month: number; // 0-indexed (0..11)
  year: number;
  onImportInvoice?: (cardId: number) => void;
}

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export default function CreditCardStatementModal({
  isOpen,
  onClose,
  cardBill,
  categories,
  month,
  year,
  onImportInvoice,
}: CreditCardStatementModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [showAddForm, setShowAddForm] = useState(false);
  const [editingDeposit, setEditingDeposit] = useState(false);
  const [monthDepositInput, setMonthDepositInput] = useState("");
  const [editingItem, setEditingItem] = useState<Bill | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [installmentsCount, setInstallmentsCount] = useState("1");
  const [startInstallment, setStartInstallment] = useState("1");
  const getTodayIso = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  };
  const [purchaseDate, setPurchaseDate] = useState(getTodayIso);

  const extractUserNote = (desc?: string | null): string => {
    if (!desc) return "";
    const parts = desc.split(" • ").map((p) => p.trim());
    const filtered = parts.filter(
      (p) =>
        p &&
        !p.startsWith("Compra em ") &&
        !p.startsWith("Compra no ") &&
        !p.startsWith("Importado") &&
        p !== cardBill?.name
    );
    return filtered.join(" • ");
  };

  const resetForm = () => {
    setEditingItem(null);
    setName("");
    setNote("");
    setAmount("");
    setCategoryId("");
    setInstallmentsCount("1");
    setStartInstallment("1");
    setPurchaseDate(getTodayIso());
  };

  const startEditItem = (item: Bill) => {
    setEditingItem(item);
    setName(item.name || "");
    setNote(extractUserNote(item.description));
    setAmount(String(item.amount || ""));
    setCategoryId(item.categoryId ? String(item.categoryId) : "");
    const match = item.description?.match(/Compra em (\d{2})\/(\d{2})\/(\d{4})/);
    if (match) {
      setPurchaseDate(`${match[3]}-${match[2]}-${match[1]}`);
    } else if (item.dueDate) {
      setPurchaseDate(String(item.dueDate).split("T")[0]);
    } else {
      setPurchaseDate(getTodayIso());
    }
    setShowAddForm(true);
  };

  const { data, isLoading } = useQuery<{ card: Bill; items: Bill[]; total: number }>({
    queryKey: [`/api/bills/${cardBill?.id}/card-items`, month, year],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/bills/${cardBill!.id}/card-items?month=${month}&year=${year}`);
      return res.json();
    },
    enabled: isOpen && Boolean(cardBill?.id),
  });

  const items = data?.items || [];
  const total = data?.total || 0;

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: [`/api/bills/${cardBill?.id}/card-items`] });
    queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
  };

  const addPurchaseMutation = useMutation({
    mutationFn: async () => {
      if (!cardBill) throw new Error("Cartão inválido");
      const parsedAmount = parseFloat(amount);
      if (!name.trim()) throw new Error("Informe o nome da compra");
      if (isNaN(parsedAmount) || parsedAmount <= 0) throw new Error("Informe um valor válido");

      const count = Math.min(Math.max(parseInt(installmentsCount || "1", 10) || 1, 1), 120);
      const startInst = Math.min(Math.max(parseInt(startInstallment || "1", 10) || 1, 1), count);
      const isInstallment = count > 1;
      const pad = (n: number) => String(n).padStart(2, "0");
      const lastDayOfStatementMonth = new Date(year, month + 1, 0).getDate();
      const statementDay = Math.min(cardBill.dueDay || 10, lastDayOfStatementMonth);
      // Sempre vincula o vencimento à fatura do mês/ano aberto no modal (independente da data da compra)
      const statementDueDate = `${year}-${pad(month + 1)}-${pad(statementDay)}`;
      const formattedPurchaseDate = purchaseDate
        ? purchaseDate.split("-").reverse().join("/")
        : null;
      const selectedCatId = categoryId ? parseInt(categoryId, 10) : cardBill.categoryId || categories[0]?.id || null;

      const baseDesc = formattedPurchaseDate
        ? `Compra em ${formattedPurchaseDate} • ${cardBill.name}`
        : `Compra no ${cardBill.name}`;
      const cleanNote = note.trim();

      return apiRequest("POST", "/api/bills", {
        name: name.trim(),
        description: cleanNote ? `${cleanNote} • ${baseDesc}` : baseDesc,
        amount: parsedAmount.toFixed(2),
        categoryId: selectedCatId,
        isRecurring: false,
        isInstallment,
        totalInstallments: isInstallment ? count : null,
        currentInstallment: isInstallment ? startInst : null,
        originalAmount: isInstallment ? (parsedAmount * count).toFixed(2) : null,
        dueDate: statementDueDate,
        dueDay: statementDay,
        isCreditCard: false,
        parentBillId: cardBill.id,
      });
    },
    onSuccess: () => {
      const count = parseInt(installmentsCount || "1", 10) || 1;
      toast({
        title: "Compra lançada na fatura!",
        description: count > 1
          ? `${name} (${count}x de ${formatCurrency(parseFloat(amount))}) adicionada ao ${cardBill?.name}.`
          : `${name} (${formatCurrency(parseFloat(amount))}) adicionada ao ${cardBill?.name}.`,
      });
      resetForm();
      setShowAddForm(false);
      invalidateAll();
    },
    onError: (err: any) => {
      toast({
        title: "Erro ao lançar compra",
        description: err.message || "Verifique os dados informados.",
        variant: "destructive",
      });
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: async () => {
      if (!cardBill || !editingItem) throw new Error("Lançamento inválido");
      const parsedAmount = parseFloat(amount);
      if (!name.trim()) throw new Error("Informe o nome da compra");
      if (isNaN(parsedAmount) || parsedAmount <= 0) throw new Error("Informe um valor válido");

      const formattedPurchaseDate = purchaseDate
        ? purchaseDate.split("-").reverse().join("/")
        : null;
      const selectedCatId = categoryId
        ? parseInt(categoryId, 10)
        : editingItem.categoryId || cardBill.categoryId || categories[0]?.id || null;

      const baseDesc = formattedPurchaseDate
        ? `Compra em ${formattedPurchaseDate} • ${cardBill.name}`
        : `Compra no ${cardBill.name}`;
      const cleanNote = note.trim();

      return apiRequest("PATCH", `/api/bills/${editingItem.id}`, {
        name: name.trim(),
        amount: parsedAmount.toFixed(2),
        categoryId: selectedCatId,
        description: cleanNote ? `${cleanNote} • ${baseDesc}` : baseDesc,
      });
    },
    onSuccess: () => {
      toast({
        title: "Lançamento atualizado!",
        description: `${name} (${formatCurrency(parseFloat(amount))}) atualizado na fatura.`,
      });
      resetForm();
      setShowAddForm(false);
      invalidateAll();
    },
    onError: (err: any) => {
      toast({
        title: "Erro ao atualizar lançamento",
        description: err.message || "Verifique os dados informados.",
        variant: "destructive",
      });
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: async (itemId: number) => {
      return apiRequest("DELETE", `/api/bills/${itemId}`);
    },
    onSuccess: () => {
      toast({ title: "Lançamento removido da fatura" });
      invalidateAll();
    },
    onError: () => {
      toast({ title: "Erro ao remover lançamento", variant: "destructive" });
    },
  });

  const updateMonthDepositMutation = useMutation({
    mutationFn: async (newDeposit: number) => {
      if (!cardBill) throw new Error("Cartão inválido");
      const ymKey = `${year}-${String(month + 1).padStart(2, "0")}`;
      return apiRequest("PATCH", `/api/bills/${cardBill.id}`, {
        overrideMonth: ymKey,
        overrideAmount: Math.max(0, newDeposit),
      });
    },
    onSuccess: () => {
      toast({
        title: `Saldo de ${MONTH_NAMES[month]}/${year} atualizado!`,
        description: "Os demais meses continuam inalterados.",
      });
      setEditingDeposit(false);
      invalidateAll();
    },
    onError: () => {
      toast({ title: "Erro ao atualizar saldo do mês", variant: "destructive" });
    },
  });

  if (!cardBill) return null;

  const parsedCount = Math.min(Math.max(parseInt(installmentsCount || "1", 10) || 1, 1), 120);
  const parsedVal = parseFloat(amount || "0") || 0;
  const isBenefitCard = cardBill.cardType === "benefit";
  const resolvedCard = data?.card ?? cardBill;
  const depositedAmount = isBenefitCard
    ? getBenefitDepositForMonth(resolvedCard, month, year)
    : Number((resolvedCard as any)?.amount ?? 0);
  const remainingBalance = Math.max(0, depositedAmount - total);
  const usedPercent = depositedAmount > 0 ? Math.min(100, Math.round((total / depositedAmount) * 100)) : 0;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[500px] p-0 overflow-hidden max-h-[82vh] flex flex-col border border-[#d4af37]/40 shadow-2xl rounded-2xl bg-[#16092b]/95 backdrop-blur-2xl text-purple-50">
        {/* Cabeçalho em destaque Roxo + Dourado */}
        <div className="bg-gradient-to-r from-[#2c1254] via-[#1f0c3d] to-[#16082c] border-b border-[#d4af37]/35 px-5 pt-5 pb-4 shrink-0">
          <div className="flex items-center justify-between pr-7">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center border shadow-sm ${
                isBenefitCard
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/45"
                  : "bg-gradient-to-br from-[#d4af37]/25 to-[#b8860b]/15 text-[#f3dc88] border-[#d4af37]/45"
              }`}>
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white leading-tight">{cardBill.name}</h2>
                <p className="text-xs text-purple-200/70">
                  {isBenefitCard
                    ? `Vale / Benefício • ${MONTH_NAMES[month]} / ${year} • Depósito dia ${cardBill.dueDay || 1}`
                    : `Fatura de ${MONTH_NAMES[month]} / ${year} • Vence dia ${cardBill.dueDay || 10}`}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 bg-[#0d041b]/80 border border-[#d4af37]/25 rounded-xl px-4 py-3 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              {isBenefitCard ? (
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <div>
                    <p className="text-[10px] uppercase font-bold tracking-wider text-emerald-300/80">
                      Saldo Restante
                    </p>
                    <p className="text-2xl font-black text-emerald-400 tabular-nums">
                      {formatCurrency(remainingBalance)}
                    </p>
                  </div>
                  <div className="text-xs text-purple-200/75 tabular-nums">
                    {editingDeposit ? (
                      <div className="flex items-center gap-1.5 mb-1">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={monthDepositInput}
                          onChange={(e) => setMonthDepositInput(e.target.value)}
                          placeholder="0,00"
                          title={`Saldo depositado somente em ${MONTH_NAMES[month]}/${year} (0 = não recebeu neste mês)`}
                          className="h-7 w-24 text-xs bg-[#1b0b33] border-[#d4af37]/40 text-white px-2 rounded-md"
                        />
                        <button
                          type="button"
                          onClick={() => updateMonthDepositMutation.mutate(parseFloat(monthDepositInput.replace(",", ".")) || 0)}
                          disabled={updateMonthDepositMutation.isPending}
                          title="Salvar saldo só deste mês"
                          className="p-1 rounded-md bg-emerald-500/25 text-emerald-300 hover:bg-emerald-500/40"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingDeposit(false)}
                          title="Cancelar"
                          className="p-1 rounded-md bg-white/10 text-purple-200 hover:bg-white/20"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span>Depositado: <strong className="text-white">{formatCurrency(depositedAmount)}</strong></span>
                        <button
                          type="button"
                          onClick={() => {
                            setMonthDepositInput(depositedAmount.toFixed(2));
                            setEditingDeposit(true);
                          }}
                          title={`Alterar valor depositado só em ${MONTH_NAMES[month]}/${year} (coloque 0 se não recebeu neste mês)`}
                          className="p-0.5 rounded text-[#f3dc88]/75 hover:text-[#f3dc88] hover:bg-white/10 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <div>Consumido: <strong className="text-[#f3dc88]">{formatCurrency(total)}</strong> ({items.length})</div>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-[10px] uppercase font-bold tracking-wider text-purple-200/65">
                    Total da Fatura ({items.length} {items.length === 1 ? "lançamento" : "lançamentos"})
                  </p>
                  <p className="text-2xl font-black text-[#f3dc88] tabular-nums">
                    {formatCurrency(total)}
                  </p>
                </div>
              )}
              <div className="flex items-center gap-1.5 shrink-0">
                {onImportInvoice && (
                  <ExpandButton
                    size="sm"
                    variant="glass"
                    onClick={() => onImportInvoice(cardBill.id)}
                    icon={<FileUp className="w-4 h-4" />}
                    label="Importar"
                  />
                )}
                <ExpandButton
                  size="sm"
                  variant="gold"
                  onClick={() => {
                    if (showAddForm) {
                      resetForm();
                      setShowAddForm(false);
                    } else {
                      resetForm();
                      setShowAddForm(true);
                    }
                  }}
                  icon={<Plus className="w-4 h-4" />}
                  label={showAddForm ? "Fechar" : isBenefitCard ? "Lançar Consumo" : "Lançar Compra"}
                />
              </div>
            </div>

            {isBenefitCard && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-purple-950/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      usedPercent >= 90 ? "bg-rose-500" : usedPercent >= 70 ? "bg-amber-400" : "bg-emerald-400"
                    }`}
                    style={{ width: `${usedPercent}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-purple-200/60 font-semibold">
                  <span>{usedPercent}% consumido</span>
                  <span>{100 - usedPercent}% disponível</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Corpo rolável */}
        <div className="px-5 py-4 overflow-y-auto space-y-4 flex-1">
          {showAddForm && (
            <div className="p-4 rounded-xl bg-[#100520]/90 border border-[#d4af37]/35 space-y-3 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#f3dc88]">
                  {editingItem ? `Editar lançamento • ${cardBill.name}` : `Nova compra no ${cardBill.name}`}
                </div>
                {editingItem && (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setShowAddForm(false);
                    }}
                    title="Cancelar edição"
                    className="text-purple-200/70 hover:text-white transition-colors p-1 rounded-md hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <MoneyInput
                placeholder="0,00"
                className="pl-10 h-12 bg-[#1b0b33]/90 border border-[#d4af37]/30 focus:border-[#d4af37] text-2xl font-bold text-white rounded-xl"
                value={amount}
                onChange={setAmount}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70 block mb-1">
                    Descrição da compra
                  </label>
                  <Input
                    placeholder="Ex: Combustível, Brinquedo"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white h-9 text-sm rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70 block mb-1">
                    Categoria
                  </label>
                  <Select value={categoryId} onValueChange={setCategoryId}>
                    <SelectTrigger className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white h-9 text-sm rounded-lg">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={String(cat.id)}>
                          <span className="inline-flex items-center gap-2">
                            <CategoryIcon icon={cat.icon} name={cat.name} size={14} className="text-[#f3dc88]" />
                            <span>{cat.name}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className={`grid ${editingItem ? "grid-cols-1" : "grid-cols-2"} gap-2.5`}>
                <div>
                  <label
                    className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70 block mb-1"
                    title={`A compra sempre entra na fatura de ${MONTH_NAMES[month]}/${year}`}
                  >
                    Data da Compra
                  </label>
                  <Input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    title={`Registrada como data da compra; o lançamento entra na fatura de ${MONTH_NAMES[month]}/${year}`}
                    className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white h-9 text-xs rounded-lg"
                  />
                </div>
                {!editingItem && (
                  <div className={parsedCount > 1 ? "grid grid-cols-2 gap-2" : ""}>
                    <div>
                      <label className="text-[10px] uppercase font-bold tracking-wider text-[#f3dc88] block mb-1">
                        {parsedCount > 1 ? "Total (x)" : "Parcelas (1 = à vista)"}
                      </label>
                      <Input
                        type="number"
                        min="1"
                        max="120"
                        value={installmentsCount}
                        onChange={(e) => setInstallmentsCount(e.target.value)}
                        className="bg-[#1b0b33]/90 border-[#d4af37]/30 text-[#f3dc88] font-bold text-center h-9 text-sm rounded-lg"
                      />
                    </div>
                    {parsedCount > 1 && (
                      <div>
                        <label
                          className="text-[10px] uppercase font-bold tracking-wider text-purple-200/80 block mb-1"
                          title="Parcela inicial a lançar neste mês (ex: 6 para começar em 6/9)"
                        >
                          Começar na
                        </label>
                        <Input
                          type="number"
                          min="1"
                          max={parsedCount}
                          value={startInstallment}
                          onChange={(e) => setStartInstallment(e.target.value)}
                          title="Número da parcela inicial (padrão: 1)"
                          className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white font-bold text-center h-9 text-sm rounded-lg"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {!editingItem && parsedCount > 1 && parsedVal > 0 && (() => {
                const startInst = Math.min(Math.max(parseInt(startInstallment || "1", 10) || 1, 1), parsedCount);
                const remainingCount = parsedCount - startInst + 1;
                return (
                  <div className="rounded-lg bg-[#1b0b33]/80 border border-[#d4af37]/30 px-3 py-2 text-xs flex items-center justify-between text-purple-200/85 gap-2 flex-wrap">
                    <span>
                      <strong className="text-[#f3dc88]">
                        {startInst > 1 ? `${startInst}/${parsedCount} → ${parsedCount}/${parsedCount}` : `${parsedCount}x`}
                      </strong>{" "}
                      ({remainingCount}x de <strong className="text-white">{formatCurrency(parsedVal)}</strong>)
                    </span>
                    <span>
                      {startInst > 1 ? "Restante: " : "Total: "}
                      <strong className="text-white">{formatCurrency(parsedVal * remainingCount)}</strong>
                    </span>
                  </div>
                );
              })()}

              <div>
                <label className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70 block mb-1">
                  Observação (opcional)
                </label>
                <Input
                  placeholder="Ex: Tênis, peça do carro, presente..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white h-9 text-xs rounded-lg"
                />
              </div>

              <div className="flex justify-end pt-1">
                <ExpandButton
                  variant="gold"
                  onClick={() => (editingItem ? updateItemMutation.mutate() : addPurchaseMutation.mutate())}
                  disabled={editingItem ? updateItemMutation.isPending : addPurchaseMutation.isPending}
                  icon={(editingItem ? updateItemMutation.isPending : addPurchaseMutation.isPending)
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : <Check className="w-4 h-4" strokeWidth={2.75} />}
                  label={editingItem ? "Salvar Alterações" : "Salvar na Fatura"}
                />
              </div>
            </div>
          )}

          {/* Lista de lançamentos da fatura */}
          {isLoading ? (
            <div className="py-8 text-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#f3dc88] mx-auto" />
              <p className="text-xs text-purple-200/65 mt-2">Carregando fatura...</p>
            </div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center rounded-xl bg-[#100520]/60 border border-[#d4af37]/15">
              <Receipt className="w-8 h-8 text-[#f3dc88]/50 mx-auto mb-2" />
              <p className="text-sm font-semibold text-white">Fatura zerada neste mês</p>
              <p className="text-xs text-purple-200/60 mt-1">
                Clique em "Lançar Compra" para adicionar gastos neste cartão.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => {
                const cat = categories.find((c) => c.id === item.categoryId);
                const catColor = cat?.color || "#d4af37";
                const itemNote = extractUserNote(item.description);
                const purchaseDateMatch = item.description?.match(/Compra em (\d{2}\/\d{2}\/\d{4})/);
                const dueStr = purchaseDateMatch
                  ? `Compra ${purchaseDateMatch[1]}`
                  : item.dueDate
                    ? String(item.dueDate).split("T")[0].split("-").reverse().slice(0, 2).join("/")
                    : "";
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#100520]/80 border border-[#d4af37]/20 hover:border-[#d4af37]/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-white/10"
                        style={{ backgroundColor: `${catColor}22`, color: catColor }}
                      >
                        <CategoryIcon icon={cat?.icon} name={cat?.name} size={16} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-white truncate">{item.name}</span>
                          {item.isInstallment && item.totalInstallments && (
                            <Badge className="bg-[#d4af37]/20 text-[#f3dc88] border border-[#d4af37]/35 text-[10px] font-bold px-2 py-0 rounded-full">
                              Parcela {item.currentInstallment || 1}/{item.totalInstallments}
                            </Badge>
                          )}
                        </div>
                        {itemNote && (
                          <p className="text-[11px] text-[#f3dc88]/90 italic truncate mt-0.5" title={itemNote}>
                            {itemNote}
                          </p>
                        )}
                        <div className="flex items-center gap-2 text-[11px] text-purple-200/60 mt-0.5">
                          <span>{cat?.name || "Geral"}</span>
                          {dueStr && (
                            <>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3" /> {dueStr}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-bold text-sm text-white tabular-nums mr-0.5">
                        {formatCurrency(item.amount)}
                      </span>
                      <ExpandButton
                        size="sm"
                        variant="glass"
                        onClick={() => startEditItem(item)}
                        icon={<Pencil className="w-3.5 h-3.5" />}
                        label="Editar"
                      />
                      <ExpandButton
                        size="sm"
                        variant="danger"
                        onClick={() => deleteItemMutation.mutate(item.id)}
                        disabled={deleteItemMutation.isPending}
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        label="Remover"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
