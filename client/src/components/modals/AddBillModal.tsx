import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import type { Category, Bill } from "@shared/schema";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn, formatCurrency } from "@/lib/utils";
import { format } from "date-fns";
import { CalendarIcon, Plus, Info, Receipt, Pencil, Loader2, CreditCard, Check } from "lucide-react";
import { z } from "zod";
import { CategoryIcon } from "@/components/ui/category-icon";
import { ExpandButton } from "@/components/ui/expand-button";
import { getFrequentValues, saveFrequentValue, removeFrequentValue } from "@/lib/recentSuggestions";
import CategoryManagementModal from "./CategoryManagementModal";

// Schema validation
const billFormSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  description: z.string().optional(),
  amount: z.string().optional(),
  categoryId: z.string().optional(),
  // Recurrency
  isRecurring: z.boolean().default(false),
  dueDay: z.string().optional(), // Dia do vencimento (1-31)
  recurringStartDate: z.string().optional().nullable(),
  recurringEndDate: z.string().optional().nullable(),
  // Installments
  isInstallment: z.boolean().default(false),
  installmentsCount: z.string().optional(),
  startInstallment: z.string().optional(),
  dueDate: z.string().optional(),
  // Credit Card
  parentBillId: z.string().optional(),
});

interface BillFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  userId: string; // Keep for fetching/cache keys
  billToEdit?: Bill | null; // Optional prop for editing
}

export default function BillFormModal({ isOpen, onClose, categories, userId, billToEdit }: BillFormModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isCategoryManagementOpen, setIsCategoryManagementOpen] = useState(false);

  // Busca cartões de crédito existentes para permitir lançar compra direto num cartão
  const { data: allBills = [] } = useQuery<Bill[]>({
    queryKey: ["/api/bills"],
    enabled: isOpen,
  });
  const creditCards = allBills.filter((b) => b.isCreditCard);
  const [suggestionsTick, setSuggestionsTick] = useState(0);
  const frequentDescriptions = getFrequentValues(
    "billDescriptions",
    allBills.map((b) => b.description),
    6
  );
  void suggestionsTick;

  // Local state for UI mode to prevent form-render conflicts
  const [mode, setMode] = useState<'single' | 'recurring' | 'installment' | 'credit_card'>('single');
  const [cardSubType, setCardSubType] = useState<'credit' | 'benefit'>('credit');

  const form = useForm<z.infer<typeof billFormSchema>>({
    resolver: zodResolver(billFormSchema),
    defaultValues: {
      name: "",
      description: "",
      amount: "",
      dueDate: format(new Date(), "yyyy-MM-dd"),
      categoryId: "",
      isRecurring: false,
      isInstallment: false,
      installmentsCount: "",
      startInstallment: "1",
      recurringStartDate: format(new Date(), "yyyy-MM-dd"),
      recurringEndDate: undefined,
      parentBillId: "none",
    },
  });

  // Sync mode with form values safely
  useEffect(() => {
    form.setValue("isRecurring", mode === 'recurring' || mode === 'credit_card');
    form.setValue("isInstallment", mode === 'installment');
  }, [mode, form]);

  useEffect(() => {
    if (isOpen) {
      if (billToEdit) {
        form.reset({
          name: billToEdit.name,
          description: billToEdit.description || "",
          amount: String(billToEdit.amount),
          categoryId: String(billToEdit.categoryId || ""),
          isRecurring: billToEdit.isRecurring || false,
          dueDay: billToEdit.dueDay ? String(billToEdit.dueDay) : "",
          isInstallment: billToEdit.isInstallment || false,
          installmentsCount: billToEdit.totalInstallments ? String(billToEdit.totalInstallments) : "",
          startInstallment: billToEdit.currentInstallment ? String(billToEdit.currentInstallment) : "1",
          recurringStartDate: billToEdit.recurringStartDate ? format(new Date(billToEdit.recurringStartDate), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"),
          recurringEndDate: billToEdit.recurringEndDate ? format(new Date(billToEdit.recurringEndDate), "yyyy-MM-dd") : undefined,
          dueDate: billToEdit.dueDate ? format(new Date(billToEdit.dueDate), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"),
          parentBillId: billToEdit.parentBillId ? String(billToEdit.parentBillId) : "none",
        });

        if (billToEdit.isCreditCard) {
          setMode('credit_card');
          setCardSubType(billToEdit.cardType === 'benefit' ? 'benefit' : 'credit');
        }
        else if (billToEdit.isRecurring) setMode('recurring');
        else if (billToEdit.isInstallment) setMode('installment');
        else setMode('single');

      } else {
        form.reset({
          name: "",
          description: "",
          amount: "",
          categoryId: "",
          dueDay: "",
          installmentsCount: "",
          startInstallment: "1",
          dueDate: format(new Date(), "yyyy-MM-dd"),
          recurringStartDate: format(new Date(), "yyyy-MM-dd"),
          isRecurring: false,
          isInstallment: false,
          parentBillId: "none",
        });
        setMode('single');
        setCardSubType('credit');
      }
    }
  }, [billToEdit, isOpen, form]);

  const mutation = useMutation({
    mutationFn: async (data: z.infer<typeof billFormSchema>) => {
      const isCreditInvoiceCard = mode === 'credit_card' && cardSubType === 'credit';
      if (!isCreditInvoiceCard) {
        const parsedAmount = parseFloat(data.amount || "");
        if (isNaN(parsedAmount) || parsedAmount <= 0) {
          throw new Error(mode === 'credit_card' ? "Informe o valor depositado mensalmente no cartão" : "Informe um valor válido");
        }
      }
      if (mode !== 'credit_card' && !data.categoryId) {
        throw new Error("Selecione uma categoria");
      }

      if (mode === 'recurring' || mode === 'credit_card') {
        if (!data.dueDay || parseInt(data.dueDay) < 1 || parseInt(data.dueDay) > 31) {
          throw new Error(cardSubType === 'benefit' && mode === 'credit_card' ? "Informe o dia do depósito (1 a 31)" : "Informe o dia de vencimento (1 a 31)");
        }
      } else {
        if (!data.dueDate) throw new Error("Data de vencimento obrigatória");
      }
      if (mode === 'installment' && (!data.installmentsCount || parseInt(data.installmentsCount) < 2)) {
        throw new Error("Número de parcelas inválido");
      }

      const selectedParentCardId =
        (mode === 'single' || mode === 'installment') && data.parentBillId && data.parentBillId !== 'none'
          ? parseInt(data.parentBillId, 10)
          : null;

      const resolvedCategoryId = mode === 'credit_card'
        ? null
        : (data.categoryId ? parseInt(data.categoryId, 10) : null);

      const payload = {
        ...data,
        amount: isCreditInvoiceCard ? "0.00" : parseFloat(data.amount || "0").toFixed(2),
        dueDay: (mode === 'recurring' || mode === 'credit_card') && data.dueDay
          ? Number(data.dueDay)
          : (data.dueDate ? new Date(data.dueDate + 'T12:00:00').getDate() : null),
        dueDate: (mode === 'single' || mode === 'installment') && data.dueDate ? data.dueDate : null,
        description: data.description || null,
        categoryId: resolvedCategoryId,
        isRecurring: mode === 'recurring' || mode === 'credit_card',
        isCreditCard: mode === 'credit_card',
        cardType: mode === 'credit_card' ? cardSubType : null,
        parentBillId: selectedParentCardId,
        isInstallment: mode === 'installment',
        totalInstallments: mode === 'installment' && data.installmentsCount ? parseInt(data.installmentsCount) : null,
        currentInstallment: mode === 'installment'
          ? Math.min(
              Math.max(parseInt(data.startInstallment || "1", 10) || 1, 1),
              Math.max(parseInt(data.installmentsCount || "1", 10) || 1, 1)
            )
          : null,
        originalAmount: mode === 'installment' && data.installmentsCount
          ? (parseFloat(data.amount || "0") * parseInt(data.installmentsCount)).toFixed(2)
          : null,
        recurringStartDate: mode === 'recurring' && data.recurringStartDate ? data.recurringStartDate : null,
        recurringEndDate: mode === 'recurring' && data.recurringEndDate ? data.recurringEndDate : null,
      };

      if (data.description?.trim()) {
        saveFrequentValue("billDescriptions", data.description.trim());
        setSuggestionsTick((t) => t + 1);
      }

      if (billToEdit) {
        return apiRequest("PATCH", `/api/bills/${billToEdit.id}`, payload);
      } else {
        return apiRequest("POST", "/api/bills", payload);
      }
    },
    onSuccess: () => {
      toast({
        title: billToEdit ? "Conta atualizada" : "Conta criada",
        description: billToEdit ? "As alterações foram salvas com sucesso." : "Conta(s) adicionada(s) com sucesso.",
        className: "bg-green-50 border-green-200"
      });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      handleClose();
    },
    onError: (error: any) => {
      toast({
        title: "Erro",
        description: error.message || "Verifique os dados preenchidos.",
        variant: "destructive",
      });
    },
  });

  const handleClose = () => {
    form.reset();
    setMode('single');
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[430px] max-h-[82vh] flex flex-col p-0 overflow-hidden border border-[#d4af37]/40 shadow-2xl rounded-2xl bg-[#16092b]/95 backdrop-blur-2xl text-purple-50">

        {/* Cabeçalho em destaque Roxo + Dourado */}
        <div className="bg-gradient-to-r from-[#2c1254] via-[#1f0c3d] to-[#16082c] border-b border-[#d4af37]/35 px-5 pt-4 pb-3 shrink-0">
          <div className="flex items-center justify-between mb-3 pr-7">
            <h2 className="text-lg font-bold text-white flex items-center gap-3">
              <div className="bg-gradient-to-br from-[#d4af37]/25 to-[#b8860b]/15 text-[#f3dc88] border border-[#d4af37]/45 w-9 h-9 rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(212,175,55,0.2)]">
                {billToEdit ? <Pencil className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
              </div>
              <div>
                <span className="block leading-tight">{billToEdit ? "Editar Despesa" : "Nova Despesa"}</span>
                <span className="block text-[11px] font-medium text-purple-200/65">
                  {billToEdit ? "Atualize os dados da conta" : "Registre uma conta única, fixa ou parcelada"}
                </span>
              </div>
            </h2>
          </div>

          {/* Segmented Control */}
          <div className="flex p-1 bg-[#0d041b]/90 border border-[#d4af37]/25 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all duration-200",
                mode === 'single' ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] shadow-sm" : "text-purple-200/70 hover:text-white"
              )}
            >
              Única
            </button>
            <button
              type="button"
              onClick={() => setMode('recurring')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all duration-200",
                mode === 'recurring' ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] shadow-sm" : "text-purple-200/70 hover:text-white"
              )}
            >
              Recorrente
            </button>
            <button
              type="button"
              onClick={() => setMode('installment')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all duration-200",
                mode === 'installment' ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] shadow-sm" : "text-purple-200/70 hover:text-white"
              )}
            >
              Parcelada
            </button>
            <button
              type="button"
              onClick={() => setMode('credit_card')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 flex items-center justify-center gap-1",
                mode === 'credit_card' ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] shadow-sm" : "text-purple-200/70 hover:text-white"
              )}
            >
              <CreditCard className="w-3.5 h-3.5" />
              Cartão
            </button>
          </div>
        </div>

        <div className="px-5 py-3.5 overflow-y-auto flex-1">
          <Form {...form}>
            <form onSubmit={form.handleSubmit((d) => mutation.mutate(d))} className="space-y-3">

              {/* Seletor de tipo de Cartão (Crédito Fatura vs Vale/Benefício Saldo) */}
              {mode === 'credit_card' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCardSubType('credit')}
                      className={cn(
                        "px-3 py-2 rounded-xl border text-xs font-bold transition-all text-left",
                        cardSubType === 'credit'
                          ? "bg-[#d4af37]/20 border-[#d4af37] text-[#f3dc88]"
                          : "bg-[#100520]/70 border-white/10 text-purple-200/70 hover:text-white"
                      )}
                    >
                      💳 Crédito (Fatura)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCardSubType('benefit')}
                      className={cn(
                        "px-3 py-2 rounded-xl border text-xs font-bold transition-all text-left",
                        cardSubType === 'benefit'
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                          : "bg-[#100520]/70 border-white/10 text-purple-200/70 hover:text-white"
                      )}
                    >
                      🍽️ Vale / Benefício (VR)
                    </button>
                  </div>

                  {cardSubType === 'credit' ? (
                    <div className="rounded-xl border border-[#d4af37]/35 bg-[#100520]/85 px-3.5 py-2.5 flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#d4af37]/15 border border-[#d4af37]/35 flex items-center justify-center text-[#f3dc88] shrink-0">
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div className="text-[11px] text-purple-200/80 leading-snug">
                        <strong className="text-[#f3dc88] block">Fatura automática</strong>
                        O valor soma automaticamente conforme você lançar compras neste cartão.
                      </div>
                    </div>
                  ) : (
                    <FormField
                      control={form.control}
                      name="amount"
                      render={({ field }) => (
                        <FormItem className="space-y-1">
                          <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-emerald-300">
                            Valor depositado por mês (Saldo VR/VA)
                          </FormLabel>
                          <FormControl>
                            <div className="relative group">
                              <MoneyInput
                                placeholder="0,00"
                                className="pl-10 h-12 bg-[#100520]/85 border border-emerald-400/35 focus:border-emerald-400 text-2xl font-bold text-white transition-all text-left placeholder:text-purple-300/35 rounded-xl"
                                value={field.value || ""}
                                onChange={field.onChange}
                                onBlur={field.onBlur}
                                disabled={field.disabled}
                              />
                            </div>
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  )}
                </div>
              )}

              {/* Amount - Hero Field (para Única, Recorrente e Parcelada) */}
              {mode !== 'credit_card' && (
                <FormField
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel className="sr-only">Valor</FormLabel>
                      <FormControl>
                        <div className="relative group">
                          <MoneyInput
                            placeholder="0,00"
                            className="pl-10 h-12 bg-[#100520]/85 border border-[#d4af37]/30 focus:border-[#d4af37] text-2xl font-bold text-white transition-all text-left placeholder:text-purple-300/35 rounded-xl"
                            value={field.value || ""}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                            disabled={field.disabled}
                          />
                        </div>
                      </FormControl>
                    </FormItem>
                  )}
                />
              )}

              {/* Name & Category Row */}
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem className={cn("space-y-1 col-span-2", mode !== 'credit_card' && "sm:col-span-1")}>
                      <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70">
                        {mode === 'credit_card' ? 'Nome do Cartão' : 'Nome'}
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder={mode === 'credit_card' ? 'Ex: Cartão Santander' : 'Ex: Mercado'}
                          className="bg-[#100520]/85 border-[#d4af37]/25 focus:border-[#d4af37] text-white h-10 text-sm rounded-xl"
                          {...field}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                {mode !== 'credit_card' && (
                  <FormField
                    control={form.control}
                    name="categoryId"
                    render={({ field }) => (
                      <FormItem className="space-y-1 col-span-2 sm:col-span-1">
                        <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70">Categoria</FormLabel>
                        <div className="flex gap-1.5">
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger className="bg-[#100520]/85 border-[#d4af37]/25 focus:ring-[#d4af37]/50 text-white h-10 text-sm rounded-xl flex-1">
                                <SelectValue placeholder="Selecione" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                              {categories.map((category) => (
                                <SelectItem key={category.id} value={String(category.id)}>
                                  <span className="inline-flex items-center gap-2">
                                    <CategoryIcon icon={category.icon} name={category.name} size={15} className="text-[#f3dc88]" />
                                    <span>{category.name}</span>
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <ExpandButton
                            variant="glass"
                            onClick={() => setIsCategoryManagementOpen(true)}
                            icon={<Plus className="h-4 w-4" />}
                            label="Categorias"
                            className="h-10 rounded-xl"
                          />
                        </div>
                      </FormItem>
                    )}
                  />
                )}
              </div>

              {/* Conditional Row based on Mode */}
              <div className="p-3.5 bg-[#100520]/80 rounded-xl border border-[#d4af37]/25 grid grid-cols-2 gap-3 items-center animate-in fade-in zoom-in-95 duration-200">
                {mode === 'recurring' || mode === 'credit_card' ? (
                  <FormField
                    key="field-due-day"
                    control={form.control}
                    name="dueDay"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-[#f3dc88]">
                          {mode === 'credit_card'
                            ? (cardSubType === 'benefit' ? 'Dia do Depósito (1-31)' : 'Dia Venc. Fatura (1-31)')
                            : 'Dia Vencimento (1-31)'}
                        </FormLabel>
                        <FormControl>
                          <Input
                            key="input-due-day"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={31}
                            placeholder="Ex: 10"
                            className="bg-[#1b0b33]/90 border-[#d4af37]/30 focus:border-[#d4af37] h-9 text-sm text-center font-bold text-[#f3dc88] rounded-lg"
                            name={field.name}
                            ref={field.ref}
                            onBlur={field.onBlur}
                            value={field.value ?? ""}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
                              field.onChange(digits);
                            }}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                ) : (
                  <FormField
                    key="field-due-date"
                    control={form.control}
                    name="dueDate"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-purple-200/75">
                          {mode === 'installment' ? '1º Vencimento' : 'Data do Pagamento'}
                        </FormLabel>
                        <FormControl>
                          <Input
                            key="input-due-date"
                            type="date"
                            className="bg-[#1b0b33]/90 border-[#d4af37]/25 focus:border-[#d4af37] text-white h-9 text-xs rounded-lg"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}

                {/* Second Column depends on mode */}
                {mode === 'single' && (
                  <div className="flex items-center justify-center text-xs text-purple-200/60 italic">
                    Despesa pontual
                  </div>
                )}

                {mode === 'installment' && (
                  <div className="grid grid-cols-2 gap-2">
                    <FormField
                      control={form.control}
                      name="startInstallment"
                      render={({ field }) => (
                        <FormItem className="space-y-1">
                          <FormLabel
                            className="text-[10px] uppercase font-bold tracking-wider text-purple-200/80"
                            title="A partir de qual parcela lançar (ex: 6 para começar em 6/9 sem gerar anteriores)"
                          >
                            Começar na
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min="1"
                              max={form.watch("installmentsCount") || "120"}
                              placeholder="1"
                              title="Número da parcela atual (padrão: 1)"
                              className="bg-[#1b0b33]/90 border-[#d4af37]/25 focus:border-[#d4af37] h-9 text-sm text-center font-bold text-white rounded-lg"
                              {...field}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="installmentsCount"
                      render={({ field }) => (
                        <FormItem className="space-y-1">
                          <FormLabel
                            className="text-[10px] uppercase font-bold tracking-wider text-[#f3dc88]"
                            title="Quantidade total de parcelas da compra (ex: 9)"
                          >
                            Total (x)
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min="2"
                              max="120"
                              placeholder="Ex: 9"
                              title="Total de parcelas"
                              className="bg-[#1b0b33]/90 border-[#d4af37]/30 focus:border-[#d4af37] h-9 text-sm text-center font-bold text-[#f3dc88] rounded-lg"
                              {...field}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>
                )}

                {mode === 'credit_card' && (
                  <div className="flex items-center justify-center text-xs text-[#f3dc88]/80 italic text-center">
                    {cardSubType === 'benefit' ? 'Saldo pré-pago (sem fatura)' : 'Fatura mensal agrupadora'}
                  </div>
                )}

                {mode === 'recurring' && (
                  <FormField
                    control={form.control}
                    name="recurringStartDate"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-purple-200/75">Início Cobrança</FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            className="bg-[#1b0b33]/90 border-[#d4af37]/25 focus:border-[#d4af37] text-white h-9 text-xs rounded-lg"
                            {...field}
                            value={field.value || ""}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}
              </div>

              {/* Opcional: vincular compra única ou parcelada a um Cartão de Crédito */}
              {(mode === 'single' || mode === 'installment') && creditCards.length > 0 && (
                <FormField
                  control={form.control}
                  name="parentBillId"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-[#f3dc88] flex items-center gap-1.5">
                        <CreditCard className="w-3 h-3" />
                        Lançar em um Cartão de Crédito (opcional)
                      </FormLabel>
                      <Select onValueChange={field.onChange} value={field.value || "none"}>
                        <FormControl>
                          <SelectTrigger className="bg-[#100520]/85 border-[#d4af37]/25 focus:ring-[#d4af37]/50 text-white h-10 text-sm rounded-xl">
                            <SelectValue placeholder="Nenhum (conta avulsa)" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                          <SelectItem value="none">Nenhum (conta avulsa)</SelectItem>
                          {creditCards.map((card) => (
                            <SelectItem key={card.id} value={String(card.id)}>
                              {card.cardType === 'benefit'
                                ? `🍽️ ${card.name} (VR • saldo mensal)`
                                : `💳 ${card.name} (vence dia ${card.dueDay || 10})`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              )}

              {/* Prévia clara do parcelamento */}
              {mode === 'installment' && (() => {
                const count = Math.min(Math.max(parseInt(form.watch("installmentsCount") || "0", 10) || 0, 0), 120);
                const startInst = Math.min(Math.max(parseInt(form.watch("startInstallment") || "1", 10) || 1, 1), Math.max(count, 1));
                const remainingCount = count >= startInst ? count - startInst + 1 : 0;
                const installmentVal = parseFloat(form.watch("amount") || "0") || 0;
                if (count < 2) return null;
                return (
                  <div className="rounded-xl border border-[#d4af37]/35 bg-[#1b0b33]/75 px-3.5 py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-[#f3d87d] gap-2 flex-wrap">
                      <span>
                        {remainingCount === 1
                          ? "Será criada 1 parcela"
                          : `Serão criadas ${remainingCount} parcelas`}
                      </span>
                      <span>
                        {startInst === count
                          ? `Parcela ${startInst}/${count}`
                          : `Parcela ${startInst}/${count} → ${count}/${count}`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-purple-200/80 gap-2 flex-wrap">
                      <span>Cada parcela: <strong className="text-white">{formatCurrency(installmentVal)}</strong></span>
                      <span>
                        {startInst > 1 ? "Total restante: " : "Total: "}
                        <strong className="text-white">{formatCurrency(installmentVal * remainingCount)}</strong>
                      </span>
                    </div>
                  </div>
                );
              })()}

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="sr-only">Observações</FormLabel>
                    <FormControl>
                      <Input
                        list="bill-descriptions-list"
                        placeholder="Observações (opcional)..."
                        className="bg-transparent border-0 border-b border-[#d4af37]/25 hover:border-[#d4af37]/45 focus:border-[#d4af37] focus:ring-0 rounded-none h-9 text-sm px-1 text-purple-50 placeholder:text-purple-300/45"
                        {...field}
                      />
                    </FormControl>
                    <datalist id="bill-descriptions-list">
                      {frequentDescriptions.map((desc) => (
                        <option key={desc} value={desc} />
                      ))}
                    </datalist>
                    {frequentDescriptions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {frequentDescriptions.map((desc) => (
                          <span
                            key={desc}
                            className="inline-flex items-center gap-1 rounded-full text-[10px] font-medium px-2 py-0.5 border bg-purple-950/60 border-[#d4af37]/20 text-purple-200/80 hover:border-[#d4af37]/55 hover:text-white transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => field.onChange(desc)}
                              title={`Usar observação "${desc}"`}
                              className="max-w-[140px] truncate"
                            >
                              {desc}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                removeFrequentValue("billDescriptions", desc);
                                setSuggestionsTick((t) => t + 1);
                              }}
                              title={`Remover sugestão "${desc}"`}
                              className="text-purple-300/45 hover:text-rose-400 leading-none"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </FormItem>
                )}
              />

              {/* Footer Action (sem botão Cancelar — fecha pelo X) */}
              <div className="pt-1 flex justify-end">
                <ExpandButton
                  type="submit"
                  variant="gold"
                  disabled={mutation.isPending}
                  icon={mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" strokeWidth={2.75} />}
                  label={billToEdit ? "Salvar Alterações" : "Adicionar Despesa"}
                />
              </div>
            </form>
          </Form>
        </div>
      </DialogContent>

      <CategoryManagementModal
        isOpen={isCategoryManagementOpen}
        onClose={() => setIsCategoryManagementOpen(false)}
        userId={userId}
        onCategoryChange={() => {
          queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
          queryClient.invalidateQueries({ queryKey: ["/api/categories"] });
        }}
      />
    </Dialog>
  );
}
