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
import { TrendingUp, Loader2 } from "lucide-react";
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

        {/* Cabeçalho em destaque Roxo + Dourado */}
        <div className="bg-gradient-to-r from-[#2c1254] via-[#1f0c3d] to-[#16082c] border-b border-[#d4af37]/35 px-5 pt-5 pb-4">
          <div className="flex items-center justify-between mb-4 pr-7">
            <h2 className="text-lg font-bold text-white flex items-center gap-3">
              <div className="bg-gradient-to-br from-[#d4af37]/25 to-[#b8860b]/15 text-[#f3dc88] border border-[#d4af37]/45 w-9 h-9 rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(212,175,55,0.2)]">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <span className="block leading-tight">Nova Receita</span>
                <span className="block text-[11px] font-medium text-purple-200/65">
                  Registre uma entrada avulsa ou recorrente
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
              Única (Extra)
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
                          className="pl-10 h-14 bg-[#100520]/85 border border-[#d4af37]/30 focus:border-[#d4af37] text-3xl font-bold text-white transition-all text-left placeholder:text-purple-300/35 rounded-xl"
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
                      <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70">Descrição</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Ex: Salário"
                          className="bg-[#100520]/85 border-[#d4af37]/25 focus:border-[#d4af37] text-white h-10 text-sm rounded-xl"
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
                      <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-purple-200/70">Fonte</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="bg-[#100520]/85 border-[#d4af37]/25 focus:ring-[#d4af37]/50 text-white h-10 text-sm rounded-xl">
                            <SelectValue placeholder="Selecione" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className="bg-[#16092b] border-[#d4af37]/30 text-purple-50">
                          {activeSources.map((source) => (
                            <SelectItem key={source.id} value={String(source.id)}>
                              <div className="flex items-center space-x-2">
                                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: source.color }} />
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
              <div className="p-3.5 bg-[#100520]/80 rounded-xl border border-[#d4af37]/25 grid grid-cols-2 gap-3 items-center animate-in fade-in zoom-in-95 duration-200">
                {mode === 'recurring' ? (
                  <FormField
                    control={form.control}
                    name="receiptDay"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-[#f3dc88]">Dia Recebimento</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="1"
                            max="31"
                            placeholder="Dia (1-31)"
                            className="bg-[#1b0b33]/90 border-[#d4af37]/30 focus:border-[#d4af37] h-9 text-sm text-center font-bold text-[#f3dc88] rounded-lg"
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
                        <FormLabel className="text-[10px] uppercase font-bold tracking-wider text-purple-200/75">Data Prevista</FormLabel>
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

                <div className="flex items-center justify-center text-xs text-purple-200/60 italic">
                  {mode === 'recurring' ? "Receita mensal" : "Receita avulsa"}
                </div>
              </div>

              {/* Botões de Ação */}
              <div className="pt-2 flex gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleClose}
                  className="flex-1 rounded-xl border border-white/10 bg-white/5 text-purple-200/80 hover:bg-white/10 hover:text-white font-semibold h-11 transition-all"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  className="flex-[2] rounded-xl bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] hover:brightness-110 text-[#110622] shadow-[0_6px_20px_rgba(212,175,55,0.28)] font-bold h-11 transition-all"
                  disabled={createIncomeMutation.isPending}
                >
                  {createIncomeMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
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
