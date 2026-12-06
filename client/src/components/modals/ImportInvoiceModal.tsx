import { useState, useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ExpandButton } from "@/components/ui/expand-button";
import { CategoryIcon } from "@/components/ui/category-icon";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";
import type { Bill, Category } from "@shared/schema";
import {
  FileUp,
  Sparkles,
  Loader2,
  Check,
  Trash2,
  ArrowLeft,
  FileText,
  Upload,
  CheckSquare,
  Square,
  Calendar,
} from "lucide-react";

interface ImportInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  bills: Bill[];
  categories: Category[];
  defaultMonth: number; // 0-11
  defaultYear: number;
  defaultCardId?: number | null;
}

interface ReviewItem {
  uid: string;
  selected: boolean;
  name: string;
  note: string;
  amount: string;
  purchaseDate: string;
  currentInstallment: string;
  totalInstallments: string;
  categoryId: string;
  /** "card:<id>" | "standalone:debit" | "standalone:pix" | "standalone:pending" */
  destination: string;
}

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export default function ImportInvoiceModal({
  isOpen,
  onClose,
  bills,
  categories,
  defaultMonth,
  defaultYear,
  defaultCardId = null,
}: ImportInvoiceModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const creditCards = bills.filter((b) => b.isCreditCard && b.cardType !== "benefit");
  const benefitCards = bills.filter((b) => b.isCreditCard && b.cardType === "benefit");

  const getInitialDestination = () => {
    if (defaultCardId) return `card:${defaultCardId}`;
    if (creditCards.length > 0) return `card:${creditCards[0].id}`;
    if (benefitCards.length > 0) return `card:${benefitCards[0].id}`;
    return "standalone:pending";
  };

  const [step, setStep] = useState<"upload" | "review">("upload");
  const [inputMode, setInputMode] = useState<"file" | "text">("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState("");
  const [targetMonth, setTargetMonth] = useState(String(defaultMonth));
  const [targetYear, setTargetYear] = useState(String(defaultYear));
  const [defaultDestination, setDefaultDestination] = useState(getInitialDestination);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);

  useEffect(() => {
    if (isOpen) {
      setTargetMonth(String(defaultMonth));
      setTargetYear(String(defaultYear));
      setDefaultDestination(getInitialDestination());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, defaultMonth, defaultYear, defaultCardId]);

  const handleClose = () => {
    setStep("upload");
    setSelectedFile(null);
    setRawText("");
    setReviewItems([]);
    onClose();
  };

  const parseMutation = useMutation({
    mutationFn: async () => {
      if (inputMode === "file" && !selectedFile) {
        throw new Error("Selecione um arquivo (PDF, imagem, CSV, Excel ou OFX).");
      }
      if (inputMode === "text" && !rawText.trim()) {
        throw new Error("Cole o texto da fatura ou extrato para analisar.");
      }

      const csrfResponse = await fetch("/api/csrf-token", { credentials: "include" });
      const { csrfToken } = await csrfResponse.json();

      const formData = new FormData();
      formData.append("targetYear", targetYear);
      if (inputMode === "file" && selectedFile) {
        formData.append("file", selectedFile);
      } else {
        formData.append("rawText", rawText);
      }

      const res = await fetch("/api/bills/parse-invoice", {
        method: "POST",
        headers: {
          "x-csrf-token": csrfToken,
        },
        credentials: "include",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || "Erro ao analisar fatura.");
      }
      return data as { items: Array<{
        name: string;
        amount: number;
        purchaseDate: string | null;
        currentInstallment: number;
        totalInstallments: number;
        categoryId: number | null;
      }> };
    },
    onSuccess: (data) => {
      if (!data.items || data.items.length === 0) {
        toast({
          title: "Nenhum lançamento encontrado",
          description: "Não conseguimos identificar compras nesse arquivo/texto. Tente outro formato ou cole as linhas da fatura.",
          variant: "destructive",
        });
        return;
      }

      const mapped: ReviewItem[] = data.items.map((item, idx) => ({
        uid: `${Date.now()}-${idx}`,
        selected: true,
        name: item.name,
        note: "",
        amount: item.amount.toFixed(2),
        purchaseDate: item.purchaseDate || "",
        currentInstallment: String(item.currentInstallment || 1),
        totalInstallments: String(item.totalInstallments || 1),
        categoryId: item.categoryId ? String(item.categoryId) : (categories[0]?.id ? String(categories[0].id) : ""),
        destination: defaultDestination,
      }));
      setReviewItems(mapped);
      setStep("review");
      toast({
        title: `${mapped.length} lançamento(s) identificado(s)!`,
        description: "Marque apenas os seus, ajuste o destino se quiser e clique em Importar.",
      });
    },
    onError: (err: any) => {
      toast({
        title: "Erro ao ler fatura",
        description: err?.message || "Verifique o arquivo enviado.",
        variant: "destructive",
      });
    },
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      const selected = reviewItems.filter((item) => item.selected);
      if (selected.length === 0) {
        throw new Error("Selecione pelo menos um lançamento para importar.");
      }

      const payloadItems = selected.map((item) => {
        const isCard = item.destination.startsWith("card:");
        const parentBillId = isCard ? parseInt(item.destination.slice(5), 10) : null;
        const isPaid = item.destination === "standalone:debit" || item.destination === "standalone:pix";
        const paymentMethod =
          item.destination === "standalone:debit"
            ? "debit"
            : item.destination === "standalone:pix"
              ? "pix"
              : null;

        return {
          name: item.name.trim(),
          note: item.note.trim() || undefined,
          amount: parseFloat(item.amount.replace(",", ".")) || 0,
          purchaseDate: item.purchaseDate || null,
          currentInstallment: Math.max(parseInt(item.currentInstallment || "1", 10) || 1, 1),
          totalInstallments: Math.max(parseInt(item.totalInstallments || "1", 10) || 1, 1),
          categoryId: item.categoryId ? parseInt(item.categoryId, 10) : null,
          parentBillId,
          isPaid,
          paymentMethod,
        };
      });

      const res = await apiRequest("POST", "/api/bills/import-batch", {
        targetMonth: parseInt(targetMonth, 10),
        targetYear: parseInt(targetYear, 10),
        items: payloadItems,
      });
      return res.json() as Promise<{
        importedItemsCount: number;
        createdBillsCount: number;
        updatedBillsCount?: number;
        skippedBillsCount?: number;
      }>;
    },
    onSuccess: (data) => {
      const parts: string[] = [];
      if (data.createdBillsCount > 0) parts.push(`${data.createdBillsCount} nova(s) criada(s)`);
      if ((data.updatedBillsCount || 0) > 0) parts.push(`${data.updatedBillsCount} atualizada(s)`);
      if ((data.skippedBillsCount || 0) > 0) parts.push(`${data.skippedBillsCount} já existente(s) ignorada(s)`);

      toast({
        title: "Importação concluída (sem duplicidades)!",
        description: parts.length > 0 ? parts.join(" • ") : `${data.importedItemsCount} item(s) processado(s).`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      handleClose();
    },
    onError: (err: any) => {
      toast({
        title: "Erro ao importar lançamentos",
        description: err?.message || "Tente novamente.",
        variant: "destructive",
      });
    },
  });

  const updateItem = (uid: string, patch: Partial<ReviewItem>) => {
    setReviewItems((prev) => prev.map((it) => (it.uid === uid ? { ...it, ...patch } : it)));
  };

  const removeItem = (uid: string) => {
    setReviewItems((prev) => prev.filter((it) => it.uid !== uid));
  };

  const selectedItems = reviewItems.filter((i) => i.selected);
  const allSelected = reviewItems.length > 0 && selectedItems.length === reviewItems.length;
  const selectedTotal = selectedItems.reduce(
    (sum, i) => sum + (parseFloat(i.amount.replace(",", ".")) || 0),
    0
  );

  const toggleSelectAll = () => {
    const next = !allSelected;
    setReviewItems((prev) => prev.map((i) => ({ ...i, selected: next })));
  };

  const applyDestinationToSelected = (dest: string) => {
    setDefaultDestination(dest);
    setReviewItems((prev) => prev.map((i) => (i.selected ? { ...i, destination: dest } : i)));
  };

  const normalizeForDup = (s: string) =>
    (s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const itemAlreadyExistsInMonth = (item: ReviewItem): boolean => {
    const tMonth = parseInt(targetMonth, 10);
    const tYear = parseInt(targetYear, 10);
    const itemParentId = item.destination.startsWith("card:") ? parseInt(item.destination.slice(5), 10) : null;
    const itemNorm = normalizeForDup(item.name);
    const itemAmt = parseFloat(item.amount.replace(",", ".")) || 0;
    const curr = Math.max(parseInt(item.currentInstallment || "1", 10) || 1, 1);
    const total = Math.max(parseInt(item.totalInstallments || "1", 10) || 1, curr);

    return bills.some((b) => {
      if (b.isCreditCard) return false;
      if ((b.parentBillId ?? null) !== itemParentId) return false;
      if (!b.dueDate) return false;
      const [y, m] = String(b.dueDate).split("T")[0].split("-").map(Number);
      if (y !== tYear || m - 1 !== tMonth) return false;
      if (total > 1 && b.totalInstallments && b.totalInstallments > 1) {
        if (b.currentInstallment !== curr || b.totalInstallments !== total) return false;
      }
      const bNorm = normalizeForDup(b.name);
      if (bNorm === itemNorm) return true;
      const sameAmt = Math.abs(Number(b.amount || 0) - itemAmt) < 0.02;
      return sameAmt && itemNorm.length >= 4 && bNorm.length >= 4 && (bNorm.includes(itemNorm) || itemNorm.includes(bNorm));
    });
  };

  const renderDestinationOptions = () => (
    <>
      {creditCards.map((card) => (
        <SelectItem key={`card-${card.id}`} value={`card:${card.id}`}>
          💳 {card.name} (Crédito • dia {card.dueDay || 10})
        </SelectItem>
      ))}
      {benefitCards.map((card) => (
        <SelectItem key={`vr-${card.id}`} value={`card:${card.id}`}>
          🍽️ {card.name} (VR / Benefício)
        </SelectItem>
      ))}
      <SelectItem value="standalone:debit">💳 Débito (avulsa já paga)</SelectItem>
      <SelectItem value="standalone:pix">⚡ PIX (avulsa já paga)</SelectItem>
      <SelectItem value="standalone:pending">💵 Despesa Avulsa (pendente)</SelectItem>
    </>
  );

  const currentYearNum = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => String(currentYearNum - 1 + i));

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-3xl p-0 overflow-hidden max-h-[85vh] flex flex-col border border-[#d4af37]/40 shadow-2xl rounded-2xl bg-[#16092b]/95 backdrop-blur-2xl text-purple-50">
        {/* Header Roxo + Dourado */}
        <div className="bg-gradient-to-r from-[#2c1254] via-[#1f0c3d] to-[#16082c] border-b border-[#d4af37]/35 px-5 py-4 shrink-0">
          <div className="flex items-center justify-between pr-8">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#d4af37]/25 to-[#b8860b]/15 text-[#f3dc88] border border-[#d4af37]/45 flex items-center justify-center shadow-sm">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
                  Importar Fatura / Extrato com IA
                </h2>
                <p className="text-xs text-purple-200/70">
                  {step === "upload"
                    ? "Envie PDF, print, CSV, Excel, OFX ou cole o texto — a IA detecta parcelas e categorias"
                    : `Revise, escolha quais dívidas são suas e atrele ao cartão, VR ou débito (${MONTH_NAMES[Number(targetMonth)]}/${targetYear})`}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Barra fixa de revisão (fora da área de scroll para nunca sobrepor itens) */}
        {step === "review" && (
          <div className="px-5 py-2.5 bg-[#120624] border-b border-[#d4af37]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={toggleSelectAll}
                title={allSelected ? "Desmarcar todos" : "Selecionar todos"}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f3dc88] hover:text-white transition-colors"
              >
                {allSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                {allSelected ? "Desmarcar todos" : "Selecionar todos"}
              </button>
              <Badge className="bg-[#d4af37]/20 text-[#f3dc88] border border-[#d4af37]/35 text-[11px]">
                {selectedItems.length}/{reviewItems.length} selecionados
              </Badge>
              <span className="text-xs font-black text-white tabular-nums">
                Total: {formatCurrency(selectedTotal)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider text-purple-200/70 font-bold whitespace-nowrap">
                Atrelar selecionados:
              </span>
              <Select value={defaultDestination} onValueChange={applyDestinationToSelected}>
                <SelectTrigger className="bg-[#1b0b33]/90 border-[#d4af37]/30 text-white h-8 text-xs rounded-lg w-[195px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                  {renderDestinationOptions()}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {/* Corpo rolável */}
        <div className="px-5 py-4 overflow-y-auto flex-1 space-y-4">
          {step === "upload" ? (
            <>
              {/* Mês/Ano da Fatura e Destino Padrão */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#100520]/80 border border-[#d4af37]/25">
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-wider text-purple-200/75 block mb-1">
                    Mês da Fatura
                  </label>
                  <Select value={targetMonth} onValueChange={setTargetMonth}>
                    <SelectTrigger className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white h-9 text-xs rounded-lg">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                      {MONTH_NAMES.map((m, idx) => (
                        <SelectItem key={m} value={String(idx)}>
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-[10px] uppercase font-bold tracking-wider text-purple-200/75 block mb-1">
                    Ano
                  </label>
                  <Select value={targetYear} onValueChange={setTargetYear}>
                    <SelectTrigger className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white h-9 text-xs rounded-lg">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                      {years.map((y) => (
                        <SelectItem key={y} value={y}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-[10px] uppercase font-bold tracking-wider text-[#f3dc88] block mb-1">
                    Destino Padrão
                  </label>
                  <Select value={defaultDestination} onValueChange={setDefaultDestination}>
                    <SelectTrigger className="bg-[#1b0b33]/90 border-[#d4af37]/30 text-white h-9 text-xs rounded-lg">
                      <SelectValue placeholder="Onde lançar" />
                    </SelectTrigger>
                    <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                      {renderDestinationOptions()}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Alternar Arquivo vs Texto Colado */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setInputMode("file")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition-all ${
                    inputMode === "file"
                      ? "bg-[#d4af37]/20 border-[#d4af37] text-[#f3dc88]"
                      : "bg-[#100520]/60 border-white/10 text-purple-200/70 hover:text-white"
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Enviar Arquivo (PDF, Print, CSV, Excel, OFX)
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode("text")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition-all ${
                    inputMode === "text"
                      ? "bg-[#d4af37]/20 border-[#d4af37] text-[#f3dc88]"
                      : "bg-[#100520]/60 border-white/10 text-purple-200/70 hover:text-white"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Colar Texto da Fatura
                </button>
              </div>

              {inputMode === "file" ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-[#d4af37]/35 hover:border-[#d4af37]/75 bg-[#100520]/70 rounded-2xl p-7 text-center cursor-pointer transition-all group"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.xlsx,.xls,.ofx,.txt"
                    className="hidden"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                  <div className="w-12 h-12 rounded-2xl bg-[#d4af37]/15 border border-[#d4af37]/35 text-[#f3dc88] flex items-center justify-center mx-auto mb-3 group-hover:scale-105 transition-transform">
                    <FileUp className="w-6 h-6" />
                  </div>
                  {selectedFile ? (
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-[#f3dc88]">{selectedFile.name}</p>
                      <p className="text-xs text-purple-200/70">
                        {(selectedFile.size / 1024).toFixed(1)} KB • Clique para trocar o arquivo
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">Clique para selecionar sua fatura</p>
                      <p className="text-xs text-purple-200/65">
                        Aceita PDF da fatura, print/foto, CSV, Excel (.xlsx) ou OFX (até 10 MB)
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-purple-200/75 block">
                    Copie os lançamentos do app do banco e cole aqui:
                  </label>
                  <textarea
                    rows={7}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder={"Ex:\n15/10 MERCADO LIVRE 03/10 R$ 149,90\n18/10 UBER *TRIP R$ 32,50\n20/10 AMAZON PARC 6/9 R$ 89,00"}
                    className="w-full rounded-xl bg-[#100520]/85 border border-[#d4af37]/25 focus:border-[#d4af37] focus:outline-none p-3 text-xs text-white placeholder:text-purple-300/40 font-mono"
                  />
                </div>
              )}

              <div className="rounded-xl bg-purple-950/50 border border-[#d4af37]/20 px-3.5 py-2.5 text-[11px] text-purple-200/80 space-y-1">
                <p>
                  <strong className="text-[#f3dc88]">Como funciona:</strong> A IA lê cada item, identifica automaticamente
                  parcelas em andamento (ex: <strong className="text-white">3/10</strong> ou{" "}
                  <strong className="text-white">6/9</strong>) e na próxima tela você escolhe exatamente{" "}
                  <strong className="text-white">quais dívidas importar</strong> e{" "}
                  <strong className="text-white">em qual cartão/VR/débito</strong> lançar — sem criar parcelas retroativas.
                </p>
              </div>
            </>
          ) : (
            <>
              {/* Lista de itens para revisar/selecionar */}
              <div className="space-y-2.5">
                {reviewItems.map((item) => {
                  const curr = Math.max(parseInt(item.currentInstallment || "1", 10) || 1, 1);
                  const total = Math.max(parseInt(item.totalInstallments || "1", 10) || 1, curr);
                  const remaining = total - curr + 1;
                  const isDup = itemAlreadyExistsInMonth(item);

                  return (
                    <div
                      key={item.uid}
                      className={`p-3 rounded-xl border transition-all space-y-2.5 ${
                        item.selected
                          ? isDup
                            ? "bg-amber-500/10 border-amber-400/45"
                            : "bg-[#100520]/90 border-[#d4af37]/35"
                          : "bg-[#100520]/40 border-white/10 opacity-55"
                      }`}
                    >
                      {isDup && (
                        <div className="pl-7 -mb-1 flex items-center gap-1.5">
                          <Badge className="bg-amber-500/20 text-amber-300 border border-amber-400/40 text-[10px] font-semibold px-2 py-0">
                            Já existe neste mês • se alterou algo será atualizada, senão ignorada
                          </Badge>
                        </div>
                      )}
                      {/* Linha 1: Checkbox, Nome, Valor, Remover */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateItem(item.uid, { selected: !item.selected })}
                          title={item.selected ? "Desmarcar item (não importar)" : "Marcar item para importar"}
                          className={`shrink-0 transition-colors ${
                            item.selected ? "text-[#f3dc88]" : "text-purple-300/50 hover:text-purple-200"
                          }`}
                        >
                          {item.selected ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5" />}
                        </button>

                        <Input
                          value={item.name}
                          onChange={(e) => updateItem(item.uid, { name: e.target.value })}
                          placeholder="Nome da compra"
                          className="bg-[#1b0b33]/90 border-[#d4af37]/20 text-white h-8 text-xs font-semibold flex-1 min-w-0 rounded-lg"
                        />

                        <div className="w-28 shrink-0">
                          <Input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={item.amount}
                            onChange={(e) => updateItem(item.uid, { amount: e.target.value })}
                            title="Valor desta parcela/lançamento"
                            className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-[#f3dc88] font-bold text-right h-8 text-xs rounded-lg tabular-nums"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(item.uid)}
                          title="Remover linha da lista"
                          className="p-1.5 rounded-lg text-purple-300/60 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Linha 2: Parcela (X/Y), Categoria, Destino, Data compra */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pl-7 items-center">
                        {/* Parcela atual / total */}
                        <div className="sm:col-span-3 flex items-center gap-1" title="Parcela atual / Total de parcelas (1/1 = à vista)">
                          <span className="text-[10px] text-purple-200/65 font-semibold">Parc:</span>
                          <Input
                            type="number"
                            min="1"
                            max={total}
                            value={item.currentInstallment}
                            onChange={(e) => updateItem(item.uid, { currentInstallment: e.target.value })}
                            className="bg-[#1b0b33]/90 border-[#d4af37]/20 text-white h-7 text-xs text-center w-12 px-1 rounded-md"
                          />
                          <span className="text-purple-200/50 text-xs">/</span>
                          <Input
                            type="number"
                            min="1"
                            max="120"
                            value={item.totalInstallments}
                            onChange={(e) => updateItem(item.uid, { totalInstallments: e.target.value })}
                            className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-[#f3dc88] font-bold h-7 text-xs text-center w-12 px-1 rounded-md"
                          />
                          {total > 1 && (
                            <span className="text-[10px] text-[#f3dc88]/85 whitespace-nowrap">
                              ({remaining}x)
                            </span>
                          )}
                        </div>

                        {/* Categoria */}
                        <div className="sm:col-span-4">
                          <Select
                            value={item.categoryId}
                            onValueChange={(val) => updateItem(item.uid, { categoryId: val })}
                          >
                            <SelectTrigger className="bg-[#1b0b33]/90 border-[#d4af37]/20 text-white h-7 text-[11px] rounded-md">
                              <SelectValue placeholder="Categoria" />
                            </SelectTrigger>
                            <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                              {categories.map((cat) => (
                                <SelectItem key={cat.id} value={String(cat.id)}>
                                  <span className="inline-flex items-center gap-1.5">
                                    <CategoryIcon icon={cat.icon} name={cat.name} size={12} className="text-[#f3dc88]" />
                                    <span>{cat.name}</span>
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Destino */}
                        <div className="sm:col-span-5 flex items-center gap-1.5">
                          <Select
                            value={item.destination}
                            onValueChange={(val) => updateItem(item.uid, { destination: val })}
                          >
                            <SelectTrigger className="bg-[#1b0b33]/90 border-[#d4af37]/25 text-white h-7 text-[11px] rounded-md">
                              <SelectValue placeholder="Onde lançar" />
                            </SelectTrigger>
                            <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                              {renderDestinationOptions()}
                            </SelectContent>
                          </Select>
                          {item.purchaseDate && (
                            <span
                              className="text-[10px] text-purple-200/55 inline-flex items-center gap-0.5 shrink-0"
                              title={`Data da compra: ${item.purchaseDate.split("-").reverse().join("/")}`}
                            >
                              <Calendar className="w-3 h-3" />
                              {item.purchaseDate.split("-").reverse().slice(0, 2).join("/")}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Linha 3: Observação opcional para identificar do que se trata */}
                      <div className="pl-7">
                        <Input
                          value={item.note}
                          onChange={(e) => updateItem(item.uid, { note: e.target.value })}
                          placeholder="Observação (opcional) — ex: Tênis, peça do carro, presente..."
                          title="Anote do que se trata esta compra (salvo em todas as parcelas)"
                          className="bg-[#1b0b33]/55 border-[#d4af37]/15 focus:border-[#d4af37]/50 text-purple-100 placeholder:text-purple-300/40 h-7 text-[11px] rounded-md"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Rodapé fixo */}
        <div className="px-5 py-3.5 border-t border-[#d4af37]/25 bg-[#100520]/90 flex items-center justify-between gap-3 shrink-0">
          {step === "upload" ? (
            <>
              <span className="text-[11px] text-purple-200/60">
                Nada é salvo antes da sua revisão.
              </span>
              <ExpandButton
                variant="gold"
                onClick={() => parseMutation.mutate()}
                disabled={parseMutation.isPending}
                icon={
                  parseMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )
                }
                label={parseMutation.isPending ? "Analisando..." : "Analisar Fatura"}
              />
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setStep("upload")}
                className="text-purple-200/80 hover:text-white hover:bg-white/10 text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                Voltar / Outro arquivo
              </Button>
              <ExpandButton
                variant="gold"
                onClick={() => importMutation.mutate()}
                disabled={importMutation.isPending || selectedItems.length === 0}
                icon={
                  importMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" strokeWidth={2.75} />
                  )
                }
                label={
                  importMutation.isPending
                    ? "Importando..."
                    : `Importar (${selectedItems.length})`
                }
              />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
