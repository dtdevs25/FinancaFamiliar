import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { CalendarIcon, Plus, Info } from "lucide-react";
import { z } from "zod";
import CategoryManagementModal from "./CategoryManagementModal";

// Schema validation
const billFormSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  description: z.string().optional(),
  amount: z.string().min(1, "Valor é obrigatório").regex(/^\d+(\.\d{2})?$/, "Formato inválido (ex: 150.00)"),
  categoryId: z.string().min(1, "Categoria é obrigatória"),
  // Recurrency
  isRecurring: z.boolean().default(false),
  dueDay: z.string().optional(), // Dia do vencimento (1-31)
  recurringStartDate: z.string().optional().nullable(), // Alterado para string para evitar problemas de data no formulário
  recurringEndDate: z.string().optional().nullable(), // Alterado para string
  // Installments
  isInstallment: z.boolean().default(false),
  installmentsCount: z.string().optional(),
  dueDate: z.string().optional(),   // Alterado para string yyyy-MM-dd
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

  // Local state for UI mode to prevent form-render conflicts
  const [mode, setMode] = useState<'single' | 'recurring' | 'installment'>('single');

  const form = useForm<z.infer<typeof billFormSchema>>({
    resolver: zodResolver(billFormSchema),
    defaultValues: {
      name: "",
      description: "",
      amount: "",
      dueDate: format(new Date(), "yyyy-MM-dd"), // Padrão hoje
      categoryId: "",
      isRecurring: false,
      isInstallment: false,
      installmentsCount: "",
      recurringStartDate: format(new Date(), "yyyy-MM-dd"),
      recurringEndDate: undefined,
    },
  });

  // Sync mode with form values safely
  useEffect(() => {
    form.setValue("isRecurring", mode === 'recurring');
    form.setValue("isInstallment", mode === 'installment');
  }, [mode, form]);

  useEffect(() => {
    if (isOpen) {
      if (billToEdit) {
        form.reset({
          name: billToEdit.name,
          description: billToEdit.description || "",
          amount: String(billToEdit.amount),
          categoryId: String(billToEdit.categoryId),
          isRecurring: billToEdit.isRecurring || false,
          dueDay: billToEdit.dueDay ? String(billToEdit.dueDay) : "",
          isInstallment: billToEdit.isInstallment || false,
          installmentsCount: billToEdit.totalInstallments ? String(billToEdit.totalInstallments) : "",
          recurringStartDate: billToEdit.recurringStartDate ? format(new Date(billToEdit.recurringStartDate), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"),
          recurringEndDate: billToEdit.recurringEndDate ? format(new Date(billToEdit.recurringEndDate), "yyyy-MM-dd") : undefined,
          dueDate: billToEdit.dueDate ? format(new Date(billToEdit.dueDate), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"),
        });

        if (billToEdit.isRecurring) setMode('recurring');
        else if (billToEdit.isInstallment) setMode('installment');
        else setMode('single');

      } else {
        form.reset({
          name: "",
          description: "",
          amount: "",
          // Defaults
          dueDate: format(new Date(), "yyyy-MM-dd"),
          recurringStartDate: format(new Date(), "yyyy-MM-dd"),
          isRecurring: false,
          isInstallment: false
        });
        setMode('single');
      }
    }
  }, [billToEdit, isOpen, form]);

  const mutation = useMutation({
    mutationFn: async (data: z.infer<typeof billFormSchema>) => {
      // Manual refinements check before submit to avoid crash during render
      if (mode === 'recurring') {
        if (!data.dueDay || parseInt(data.dueDay) < 1 || parseInt(data.dueDay) > 31) {
          throw new Error("Dia de vencimento inválido");
        }
      } else {
        if (!data.dueDate) throw new Error("Data de vencimento obrigatória");
      }
      if (mode === 'installment' && (!data.installmentsCount || parseInt(data.installmentsCount) < 2)) {
        throw new Error("Número de parcelas inválido");
      }


      const payload = {
        ...data,
        amount: parseFloat(data.amount).toFixed(2),
        dueDay: mode === 'recurring' && data.dueDay ? Number(data.dueDay) : (data.dueDate ? new Date(data.dueDate + 'T12:00:00').getDate() : null),
        dueDate: (mode === 'single' || mode === 'installment') && data.dueDate ? data.dueDate : null,
        description: data.description || null,
        categoryId: data.categoryId ? parseInt(data.categoryId) : null,
        isRecurring: mode === 'recurring',
        isInstallment: mode === 'installment',
        totalInstallments: mode === 'installment' && data.installmentsCount ? parseInt(data.installmentsCount) : null,
        currentInstallment: mode === 'installment' ? 1 : null,
        recurringStartDate: mode === 'recurring' && data.recurringStartDate ? data.recurringStartDate : null,
        recurringEndDate: mode === 'recurring' && data.recurringEndDate ? data.recurringEndDate : null,
      };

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
      <DialogContent className="sm:max-w-[450px] p-0 overflow-hidden border border-[#d4af37]/40 shadow-2xl rounded-2xl bg-[#16092b]/95 backdrop-blur-2xl text-purple-50">

        {/* Compact, Cleaner Header */}
        <div className="bg-[#1b0b33]/80 border-b border-[#d4af37]/25 p-4 pb-3">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <div className="bg-[#d4af37]/20 text-[#e5c158] border border-[#d4af37]/30 w-8 h-8 rounded-lg flex items-center justify-center text-sm shadow-sm">
                <i className={`fas ${billToEdit ? 'fa-edit' : 'fa-plus'}`}></i>
              </div>
              {billToEdit ? "Editar Despesa" : "Nova Despesa"}
            </h2>
            <Button variant="ghost" size="icon" onClick={handleClose} className="h-8 w-8 text-purple-200/70 hover:text-white hover:bg-purple-500/20 rounded-full">
              <i className="fas fa-times"></i>
            </Button>
          </div>

          {/* Segmented Control - The Crash Fix & Space Saver */}
          <div className="flex p-1 bg-[#0e051d] border border-purple-300/15 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-md transition-all duration-200",
                mode === 'single' ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#c49622] text-[#0b0518] shadow-sm" : "text-purple-200/70 hover:text-white"
              )}
            >
              Única
            </button>
            <button
              type="button"
              onClick={() => setMode('recurring')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-md transition-all duration-200",
                mode === 'recurring' ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#c49622] text-[#0b0518] shadow-sm" : "text-purple-200/70 hover:text-white"
              )}
            >
              Recorrente
            </button>
            <button
              type="button"
              onClick={() => setMode('installment')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-md transition-all duration-200",
                mode === 'installment' ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#c49622] text-[#0b0518] shadow-sm" : "text-purple-200/70 hover:text-white"
              )}
            >
              Parcelada
            </button>
          </div>
        </div>

        <div className="px-5 py-4">
          <Form {...form}>
            <form onSubmit={form.handleSubmit((d) => mutation.mutate(d))} className="space-y-4">

              {/* Amount - Hero Field */}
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
                          className="pl-10 h-14 bg-gray-50 border-transparent focus:bg-white focus:border-emerald-500 text-3xl font-bold text-gray-800 transition-all text-left placeholder:text-gray-300 rounded-xl"
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          disabled={field.disabled}
                        />
                      </div>
                    </FormControl>
                  </FormItem>
                )}
              />

              {/* Name & Category Row */}
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem className="space-y-1 col-span-2 sm:col-span-1">
                      <FormLabel className="text-[10px] uppercase font-bold text-gray-500">Nome</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Ex: Mercado"
                          className="bg-gray-50 border-gray-100 focus:bg-white focus:border-emerald-500 h-10 text-sm rounded-lg"
                          {...field}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="categoryId"
                  render={({ field }) => (
                    <FormItem className="space-y-1 col-span-2 sm:col-span-1">
                      <FormLabel className="text-[10px] uppercase font-bold text-gray-500">Categoria</FormLabel>
                      <div className="flex gap-1">
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger className="bg-gray-50 border-gray-100 focus:ring-emerald-500 h-10 text-sm rounded-lg flex-1">
                              <SelectValue placeholder="Selecione" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {categories.map((category) => (
                              <SelectItem key={category.id} value={String(category.id)}>
                                <span className="mr-2">{category.icon}</span>
                                {category.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-10 w-10 shrink-0 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                          onClick={() => setIsCategoryManagementOpen(true)}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    </FormItem>
                  )}
                />
              </div>

              {/* Conditional Row based on Mode */}
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 grid grid-cols-2 gap-3 items-center animate-in fade-in zoom-in-95 duration-200">
                {mode === 'recurring' ? (
                  <FormField
                    control={form.control}
                    name="dueDay"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold text-emerald-600">Dia Vencimento</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="1"
                            max="31"
                            placeholder="Dia (1-31)"
                            className="bg-white border-emerald-100 focus:border-emerald-500 h-9 text-sm text-center font-semibold text-emerald-700"
                            {...field}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                ) : (
                  <FormField
                    control={form.control}
                    name="dueDate"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold text-gray-500">
                          {mode === 'installment' ? '1º Vencimento' : 'Data do Pagamento'}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            className="bg-white border-gray-200 focus:border-emerald-500 h-9 text-xs"
                            {...field}
                            value={field.value || ""} // Ensure controlled
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}

                {/* Second Column depends on mode */}
                {mode === 'single' && (
                  <div className="flex items-center justify-center text-xs text-gray-400 italic">
                    Despesa pontual
                  </div>
                )}

                {mode === 'installment' && (
                  <FormField
                    control={form.control}
                    name="installmentsCount"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold text-[#e5c158]">Qtd. Parcelas</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="2"
                            max="120"
                            placeholder="Ex: 10"
                            className="h-9 text-sm text-center font-bold"
                            {...field}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}

                {mode === 'recurring' && (
                  <FormField
                    control={form.control}
                    name="recurringStartDate"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold text-gray-500">Início Cobrança</FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            className="bg-white border-gray-200 focus:border-emerald-500 h-9 text-xs"
                            {...field}
                            value={field.value || ""}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}
              </div>

              {/* Prévia clara do parcelamento */}
              {mode === 'installment' && (() => {
                const count = Math.min(Math.max(parseInt(form.watch("installmentsCount") || "0", 10) || 0, 0), 120);
                const installmentVal = parseFloat(form.watch("amount") || "0") || 0;
                if (count < 2) return null;
                return (
                  <div className="rounded-xl border border-[#d4af37]/35 bg-[#1b0b33]/75 px-3.5 py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-[#f3d87d]">
                      <span>Serão criadas {count} parcelas</span>
                      <span>Parcela 1 de {count} → {count} de {count}</span>
                    </div>
                    <div className="flex items-center justify-between text-purple-200/80">
                      <span>Cada parcela: <strong className="text-white">{formatCurrency(installmentVal)}</strong></span>
                      <span>Total: <strong className="text-white">{formatCurrency(installmentVal * count)}</strong></span>
                    </div>
                  </div>
                );
              })()}

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="sr-only">Observações</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Observações (opcional)..."
                        className="bg-transparent border-0 border-b border-gray-200 hover:border-gray-300 focus:border-emerald-500 focus:ring-0 rounded-none h-8 text-sm px-0 placeholder:text-gray-400"
                        {...field}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

              {/* Footer Actions */}
              <div className="pt-2 flex gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleClose}
                  className="flex-1 rounded-xl text-gray-500 hover:bg-gray-100 font-medium h-11"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  className="flex-[2] rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-lg shadow-emerald-200 font-bold h-11 transition-all transform hover:scale-[1.02]"
                  disabled={mutation.isPending}
                >
                  {mutation.isPending ? (
                    <i className="fas fa-circle-notch fa-spin"></i>
                  ) : (
                    <>
                      {billToEdit ? "Salvar" : "Adicionar"}
                    </>
                  )}
                </Button>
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
