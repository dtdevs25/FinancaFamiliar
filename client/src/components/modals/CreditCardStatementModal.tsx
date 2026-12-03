import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { CategoryIcon } from "@/components/ui/category-icon";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";
import type { Bill, Category } from "@shared/schema";
import { CreditCard, Plus, Trash2, Calendar, Loader2, Receipt } from "lucide-react";

interface CreditCardStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  cardBill: Bill | null;
  categories: Category[];
  month: number; // 0-indexed (0..11)
  year: number;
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
}: CreditCardStatementModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [installmentsCount, setInstallmentsCount] = useState("1");
  const [dueDate, setDueDate] = useState(() => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const day = cardBill?.dueDay || new Date().getDate();
    const lastDay = new Date(year, month + 1, 0).getDate();
    return `${year}-${pad(month + 1)}-${pad(Math.min(day, lastDay))}`;
  });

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
      const isInstallment = count > 1;
      const pad = (n: number) => String(n).padStart(2, "0");
      const fallbackDay = Math.min(cardBill.dueDay || 10, new Date(year, month + 1, 0).getDate());
      const finalDueDate = dueDate || `${year}-${pad(month + 1)}-${pad(fallbackDay)}`;
      const selectedCatId = categoryId ? parseInt(categoryId, 10) : cardBill.categoryId || categories[0]?.id || null;

      return apiRequest("POST", "/api/bills", {
        name: name.trim(),
        description: `Compra no ${cardBill.name}`,
        amount: parsedAmount.toFixed(2),
        categoryId: selectedCatId,
        isRecurring: false,
        isInstallment,
        totalInstallments: isInstallment ? count : null,
        currentInstallment: isInstallment ? 1 : null,
        originalAmount: isInstallment ? (parsedAmount * count).toFixed(2) : null,
        dueDate: finalDueDate,
        dueDay: Number(finalDueDate.split("-")[2]) || cardBill.dueDay || 10,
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
      setName("");
      setAmount("");
      setInstallmentsCount("1");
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

  if (!cardBill) return null;

  const parsedCount = Math.min(Math.max(parseInt(installmentsCount || "1", 10) || 1, 1), 120);
  const parsedVal = parseFloat(amount || "0") || 0;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[540px] p-0 overflow-hidden max-h-[90vh] flex flex-col border border-[#d4af37]/40 shadow-2xl rounded-2xl bg-[#16092b]/95 backdrop-blur-2xl text-purple-50">
        {/* Cabeçalho em destaque Roxo + Dourado */}
        <div className="bg-gradient-to-r from-[#2c1254] via-[#1f0c3d] to-[#16082c] border-b border-[#d4af37]/35 px-5 pt-5 pb-4 shrink-0">
          <div className="flex items-center justify-between pr-7">
            <div className="flex items-center gap-3">
              <div className="bg-gradient-to-br from-[#d4af37]/25 to-[#b8860b]/15 text-[#f3dc88] border border-[#d4af37]/45 w-10 h-10 rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(212,175,55,0.2)]">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white leading-tight">{cardBill.name}</h2>
                <p className="text-xs text-purple-200/70">
                  Fatura de {MONTH_NAMES[month]} / {year} • Vence dia {cardBill.dueDay || 10}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between bg-[#0d041b]/80 border border-[#d4af37]/25 rounded-xl px-4 py-3">
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-purple-200/65">
                Total da Fatura ({items.length} {items.length === 1 ? "lançamento" : "lançamentos"})
              </p>
              <p className="text-2xl font-black text-[#f3dc88] tabular-nums">
                {formatCurrency(total)}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="rounded-xl bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] font-bold hover:brightness-110 h-9 px-3.5 text-xs shadow-[0_4px_14px_rgba(212,175,55,0.25)]"
            >
              <Plus className="w-4 h-4 mr-1" />
              {showAddForm ? "Fechar" : "Lançar Compra"}
            </Button>
          </div>
        </div>

        {/* Corpo rolável */}
        <div className="px-5 py-4 overflow-y-auto space-y-4 flex-1">
          {showAddForm && (
            <div className="p-4 rounded-xl bg-[#100520]/90 border border-[#d4af37]/35 space-y-3 animate-in fade-in zoom-in-95 duration-200">
              <div className="text-xs font-bold uppercase tracking-wider text-[#f3dc88]">
                Nova compra no {cardBill.name}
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

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70 block mb-1">
                    1ª Fatura / Data
                  </label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white h-9 text-xs rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-wider text-[#f3dc88] block mb-1">
                    Parcelas (1 = à vista)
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
              </div>

              {parsedCount > 1 && parsedVal > 0 && (
                <div className="rounded-lg bg-[#1b0b33]/80 border border-[#d4af37]/30 px-3 py-2 text-xs flex items-center justify-between text-purple-200/85">
                  <span>
                    <strong className="text-[#f3dc88]">{parsedCount}x</strong> de{" "}
                    <strong className="text-white">{formatCurrency(parsedVal)}</strong>
                  </span>
                  <span>
                    Total: <strong className="text-white">{formatCurrency(parsedVal * parsedCount)}</strong>
                  </span>
                </div>
              )}

              <Button
                type="button"
                onClick={() => addPurchaseMutation.mutate()}
                disabled={addPurchaseMutation.isPending}
                className="w-full rounded-xl bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] font-bold hover:brightness-110 h-10"
              >
                {addPurchaseMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "Salvar na Fatura"
                )}
              </Button>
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
                const dueStr = item.dueDate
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

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-sm text-white tabular-nums">
                        {formatCurrency(item.amount)}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteItemMutation.mutate(item.id)}
                        disabled={deleteItemMutation.isPending}
                        className="h-7 w-7 text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 rounded-lg"
                        title="Remover da fatura"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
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
