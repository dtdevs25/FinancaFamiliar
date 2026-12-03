import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { insertIncomeSchema } from "@shared/schema";
import type { IncomeSource } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { z } from "zod";

const addIncomeSchema = insertIncomeSchema.extend({
  amount: z.string().min(1, "Valor é obrigatório").regex(/^\d+(\.\d{2})?$/, "Formato inválido (ex: 2500.00)"),
  receiptDay: z.string().optional(),
  date: z.string().optional().nullable(),
  incomeSourceId: z.string().min(1, "Fonte é obrigatória"),
  source: z.string().optional(),
});

interface AddIncomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
}

export default function AddIncomeModal({ isOpen, onClose, userId }: AddIncomeModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'single' | 'recurring'>('single');

  const { data: sources = [] } = useQuery<IncomeSource[]>({
    queryKey: [`/api/income-sources`],
    enabled: isOpen,
  });

  const activeSources = sources.filter(s => s.isActive);

  const form = useForm<z.infer<typeof addIncomeSchema>>({
    resolver: zodResolver(addIncomeSchema),
    defaultValues: {
      source: "",
      description: "",
      amount: "",
      receiptDay: "",
      isRecurring: false,
      incomeSourceId: "",
      date: format(new Date(), "yyyy-MM-dd"),
    },
  });

  // Keep form in sync with Segmented Control
  useEffect(() => {
    form.setValue("isRecurring", mode === 'recurring');
  }, [mode, form]);

  const createIncomeMutation = useMutation({
    mutationFn: async (data: z.infer<typeof addIncomeSchema>) => {
      const sourceObj = sources.find(s => String(s.id) === data.incomeSourceId);
      const sourceName = sourceObj ? sourceObj.name : "Unknown";

      const payload = {
        ...data,
        source: sourceName,
        incomeSourceId: parseInt(data.incomeSourceId),
        amount: parseFloat(data.amount).toFixed(2),
        receiptDay: mode === 'recurring' && data.receiptDay ? Number(data.receiptDay) : null,
        date: mode === 'single' && data.date ? data.date : null,
        isRecurring: mode === 'recurring',
      };

      return apiRequest("POST", `/api/incomes`, payload);
    },
    onSuccess: () => {
      toast({
        title: "Receita adicionada",
        description: "A receita foi cadastrada com sucesso!",
        className: "bg-green-50 border-green-200"
      });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/incomes"] });
      handleClose();
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao criar receita",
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

        {/* Header Compacto */}
        <div className="bg-[#1b0b33]/80 border-b border-[#d4af37]/25 p-4 pb-3">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <div className="bg-[#d4af37]/20 text-[#e5c158] border border-[#d4af37]/30 w-8 h-8 rounded-lg flex items-center justify-center text-sm shadow-sm">
                <i className="fas fa-plus-circle"></i>
              </div>
              Nova Receita
            </h2>
            <Button variant="ghost" size="icon" onClick={handleClose} className="h-8 w-8 text-purple-200/70 hover:text-white hover:bg-purple-500/20 rounded-full">
              <i className="fas fa-times"></i>
            </Button>
          </div>

          {/* Segmented Control */}
          <div className="flex p-1 bg-[#0e051d] border border-purple-300/15 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-md transition-all duration-200",
                mode === 'single' ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#c49622] text-[#0b0518] shadow-sm" : "text-purple-200/70 hover:text-white"
              )}
            >
              Única (Extra)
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
          </div>
        </div>

        <div className="px-5 py-4">
          <Form {...form}>
            <form onSubmit={form.handleSubmit((d) => createIncomeMutation.mutate(d))} className="space-y-4">

              {/* Valor Hero */}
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
                          className="pl-10 h-14 bg-gray-50 border-transparent focus:bg-white focus:border-green-500 text-3xl font-bold text-gray-800 transition-all text-left placeholder:text-gray-300 rounded-xl"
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

              {/* Descrição e Fonte Grid */}
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="space-y-1 col-span-2 sm:col-span-1">
                      <FormLabel className="text-[10px] uppercase font-bold text-gray-500">Descrição</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Ex: Salário"
                          className="bg-gray-50 border-gray-100 focus:bg-white focus:border-green-500 h-10 text-sm rounded-lg"
                          {...field}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="incomeSourceId"
                  render={({ field }) => (
                    <FormItem className="space-y-1 col-span-2 sm:col-span-1">
                      <FormLabel className="text-[10px] uppercase font-bold text-gray-500">Fonte</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="bg-gray-50 border-gray-100 focus:ring-green-500 h-10 text-sm rounded-lg">
                            <SelectValue placeholder="Selecione" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {activeSources.map((source) => (
                            <SelectItem key={source.id} value={String(source.id)}>
                              <div className="flex items-center space-x-2">
                                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: source.color }} />
                                <span>{source.name}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              </div>

              {/* Linha Condicional baseada no Modo */}
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 grid grid-cols-2 gap-3 items-center animate-in fade-in zoom-in-95 duration-200">
                {mode === 'recurring' ? (
                  <FormField
                    control={form.control}
                    name="receiptDay"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold text-green-600">Dia Recebimento</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="1"
                            max="31"
                            placeholder="Dia (1-31)"
                            className="bg-white border-green-100 focus:border-green-500 h-9 text-sm text-center font-semibold text-green-700"
                            {...field}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                ) : (
                  <FormField
                    control={form.control}
                    name="date"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold text-gray-500">Data Prevista</FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            className="bg-white border-gray-200 focus:border-green-500 h-9 text-xs"
                            {...field}
                            value={field.value || ""}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}

                <div className="flex items-center justify-center text-xs text-gray-400 italic">
                  {mode === 'recurring' ? "Receita mensal" : "Receita avulsa"}
                </div>
              </div>

              {/* Botões de Ação */}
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
                  className="flex-[2] rounded-xl bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white shadow-lg shadow-green-200 font-bold h-11 transition-all transform hover:scale-[1.02]"
                  disabled={createIncomeMutation.isPending}
                >
                  {createIncomeMutation.isPending ? (
                    <i className="fas fa-circle-notch fa-spin"></i>
                  ) : (
                    "Adicionar Receita"
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
