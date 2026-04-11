import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { insertIncomeSchema } from "@shared/schema";
import type { Income, IncomeSource } from "@shared/schema";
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
import { Trash2 } from "lucide-react";
import { z } from "zod";

const editIncomeSchema = insertIncomeSchema.extend({
    amount: z.string().min(1, "Valor é obrigatório").regex(/^\d+(\.\d{2})?$/, "Formato inválido (ex: 2500.00)"),
    receiptDay: z.string().optional(),
    date: z.string().optional().nullable(),
    incomeSourceId: z.string().min(1, "Fonte é obrigatória"),
    source: z.string().optional(),
});

interface EditIncomeModalProps {
    isOpen: boolean;
    onClose: () => void;
    income: Income;
}

export default function EditIncomeModal({ isOpen, onClose, income }: EditIncomeModalProps) {
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const [mode, setMode] = useState<'single' | 'recurring'>(income.isRecurring ? 'recurring' : 'single');

    const { data: sources = [] } = useQuery<IncomeSource[]>({
        queryKey: [`/api/income-sources`],
        enabled: isOpen,
    });

    const activeSources = sources.filter(s => s.isActive || s.id === income.incomeSourceId);

    const form = useForm<z.infer<typeof editIncomeSchema>>({
        resolver: zodResolver(editIncomeSchema),
        defaultValues: {
            source: income.source || "",
            description: income.description,
            amount: String(income.amount),
            receiptDay: income.receiptDay ? String(income.receiptDay) : "",
            isRecurring: income.isRecurring ?? true,
            incomeSourceId: income.incomeSourceId ? String(income.incomeSourceId) : "",
            date: income.date ? format(new Date(income.date), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"),
        },
    });

    // Sync mode with income changes
    useEffect(() => {
        if (income) {
            form.reset({
                source: income.source || "",
                description: income.description,
                amount: String(income.amount),
                receiptDay: income.receiptDay ? String(income.receiptDay) : "",
                isRecurring: income.isRecurring ?? true,
                incomeSourceId: income.incomeSourceId ? String(income.incomeSourceId) : "",
                date: income.date ? format(new Date(income.date), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"),
            });
            setMode(income.isRecurring ? 'recurring' : 'single');
        }
    }, [income, form]);

    useEffect(() => {
        form.setValue("isRecurring", mode === 'recurring');
    }, [mode, form]);

    const updateIncomeMutation = useMutation({
        mutationFn: async (data: z.infer<typeof editIncomeSchema>) => {
            const sourceObj = sources.find(s => String(s.id) === data.incomeSourceId);
            const sourceName = sourceObj ? sourceObj.name : data.source || "Unknown";

            const payload = {
                ...data,
                source: sourceName,
                incomeSourceId: parseInt(data.incomeSourceId),
                amount: parseFloat(data.amount).toFixed(2),
                receiptDay: mode === 'recurring' && data.receiptDay ? Number(data.receiptDay) : null,
                date: mode === 'single' && data.date ? data.date : null,
                isRecurring: mode === 'recurring',
            };

            return apiRequest("PATCH", `/api/incomes/${income.id}`, payload);
        },
        onSuccess: () => {
            toast({
                title: "Receita atualizada",
                description: "As alterações foram salvas com sucesso.",
                className: "bg-green-50 border-green-200"
            });
            queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
            queryClient.invalidateQueries({ queryKey: ["/api/incomes"] });
            onClose();
        },
        onError: (error: any) => {
            toast({
                title: "Erro ao atualizar",
                description: error.message || "Verifique os dados preenchidos.",
                variant: "destructive",
            });
        },
    });

    const deleteIncomeMutation = useMutation({
        mutationFn: async () => {
            return apiRequest("DELETE", `/api/incomes/${income.id}`);
        },
        onSuccess: () => {
            toast({
                title: "Receita removida",
                description: "A receita foi excluída com sucesso.",
            });
            queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
            queryClient.invalidateQueries({ queryKey: ["/api/incomes"] });
            onClose();
        },
    });

    const handleClose = () => {
        onClose();
    };

    return (
        <Dialog open={isOpen} onOpenChange={handleClose}>
            <DialogContent className="sm:max-w-[450px] p-0 overflow-hidden border-0 shadow-2xl rounded-xl bg-white">

                {/* Header Compacto */}
                <div className="bg-white border-b border-gray-100 p-4 pb-2">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                            <div className="bg-green-100 text-green-600 w-8 h-8 rounded-lg flex items-center justify-center text-sm shadow-sm">
                                <i className="fas fa-edit"></i>
                            </div>
                            Editar Receita
                        </h2>
                        <div className="flex items-center gap-1">
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-full"
                                onClick={() => {
                                    if (confirm("Deseja realmente excluir esta receita?")) {
                                        deleteIncomeMutation.mutate();
                                    }
                                }}
                            >
                                <Trash2 size={16} />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={handleClose} className="h-8 w-8 text-gray-400 hover:text-gray-600 rounded-full">
                                <i className="fas fa-times"></i>
                            </Button>
                        </div>
                    </div>

                    {/* Segmented Control */}
                    <div className="flex p-1 bg-gray-100/80 rounded-lg">
                        <button
                            type="button"
                            onClick={() => setMode('single')}
                            className={cn(
                                "flex-1 py-1.5 text-xs font-semibold rounded-md transition-all duration-200",
                                mode === 'single' ? "bg-white text-green-700 shadow-sm" : "text-gray-500 hover:text-gray-700"
                            )}
                        >
                            Única (Extra)
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('recurring')}
                            className={cn(
                                "flex-1 py-1.5 text-xs font-semibold rounded-md transition-all duration-200",
                                mode === 'recurring' ? "bg-white text-green-700 shadow-sm" : "text-gray-500 hover:text-gray-700"
                            )}
                        >
                            Recorrente
                        </button>
                    </div>
                </div>

                <div className="px-5 py-4">
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit((d) => updateIncomeMutation.mutate(d))} className="space-y-4">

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
                                    disabled={updateIncomeMutation.isPending}
                                >
                                    {updateIncomeMutation.isPending ? (
                                        <i className="fas fa-circle-notch fa-spin"></i>
                                    ) : (
                                        "Salvar Alterações"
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
