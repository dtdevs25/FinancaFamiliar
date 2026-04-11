import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import type { Income, IncomeSource } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign, Plus, User, Wallet, Pencil, Calendar, X, Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import IncomeSourceManagementModal from "@/components/modals/IncomeSourceManagementModal";
import AddIncomeModal from "@/components/modals/AddIncomeModal";
import EditIncomeModal from "@/components/modals/EditIncomeModal";

export default function IncomePage() {
    const { user } = useAuth();
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const [showSourcesModal, setShowSourcesModal] = useState(false);
    const [showAddModal, setShowAddModal] = useState(false);
    const [editingIncome, setEditingIncome] = useState<Income | null>(null);
    const [deletingIncome, setDeletingIncome] = useState<Income | null>(null);
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth().toString());
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());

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

    const { data: sources = [] } = useQuery<IncomeSource[]>({
        queryKey: [`/api/income-sources`],
        enabled: !!user,
    });

    const { data: incomes = [] } = useQuery<Income[]>({
        queryKey: [`/api/incomes`],
        enabled: !!user,
    });

    const deleteIncomeMutation = useMutation({
        mutationFn: async (id: number) => {
            await apiRequest("DELETE", `/api/incomes/${id}`);
        },
        onSuccess: () => {
            toast({
                title: "Receita excluída",
                description: "A receita foi removida com sucesso.",
            });
            queryClient.invalidateQueries({ queryKey: [`/api/incomes`] });
            setDeletingIncome(null);
        },
        onError: (error: any) => {
            toast({
                title: "Erro ao excluir",
                description: error.message || "Ocorreu um erro ao tentar excluir a receita.",
                variant: "destructive",
            });
        },
    });

    // Filter incomes based on selected month/year
    const filteredIncomes = useMemo(() => {
        return incomes.filter(income => {
            // Always show recurring incomes
            if (income.isRecurring !== false) return true;

            // Filter one-time incomes by date
            if (income.date) {
                const [yearStr, monthStr] = String(income.date).split('T')[0].split('-');
                const incomeYear = parseInt(yearStr);
                const incomeMonth = parseInt(monthStr) - 1; // 0-indexed

                return incomeMonth === parseInt(selectedMonth) && incomeYear === parseInt(selectedYear);
            }

            return false;
        });
    }, [incomes, selectedMonth, selectedYear]);

    const formatCurrency = (amount: string) => {
        return new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        }).format(parseFloat(amount));
    };

    const formatReceiptDate = (day: number | null) => {
        if (!day) return "";
        const currentDate = new Date();
        const currentMonth = currentDate.getMonth() + 1;
        return `${day.toString().padStart(2, '0')}/${currentMonth.toString().padStart(2, '0')}`;
    };

    const getIncomesBySource = (sourceId: number) => {
        return filteredIncomes.filter(i => i.incomeSourceId === sourceId);
    };

    const getLegacyIncomes = () => {
        const activeSourceIds = sources.map(s => s.id);
        return filteredIncomes.filter(i => !i.incomeSourceId || !activeSourceIds.includes(i.incomeSourceId));
    };

    const legacyIncomes = getLegacyIncomes();

    // Calculates the total for the currently filtered view
    // Note: Recurring incomes are counted once per view. 
    // If you wanted to project them differently, logic would change, but standard behavior is "active in this month".
    const viewTotal = filteredIncomes.reduce((sum, income) => sum + Number(income.amount), 0);

    return (
        <div className="container mx-auto p-6 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Gerenciar Receitas</h1>
                    <p className="text-muted-foreground">
                        Cadastre e organize suas fontes de renda
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex items-center gap-2 bg-white dark:bg-gray-800 p-1 rounded-lg border shadow-sm h-10">
                        <Calendar size={16} className="ml-2 text-muted-foreground" />
                        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                            <SelectTrigger className="w-[130px] border-0 focus:ring-0 h-8">
                                <SelectValue placeholder="Mês" />
                            </SelectTrigger>
                            <SelectContent>
                                {months.map((month) => (
                                    <SelectItem key={month.value} value={month.value}>
                                        {month.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <div className="w-px h-4 bg-border"></div>
                        <Select value={selectedYear} onValueChange={setSelectedYear}>
                            <SelectTrigger className="w-[80px] border-0 focus:ring-0 h-8">
                                <SelectValue placeholder="Ano" />
                            </SelectTrigger>
                            <SelectContent>
                                {years.map((year) => (
                                    <SelectItem key={year} value={year}>
                                        {year}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="flex gap-2">
                        <Button
                            variant="outline"
                            onClick={() => setShowSourcesModal(true)}
                            className="flex items-center gap-2"
                        >
                            <Wallet size={16} />
                            <span className="hidden sm:inline">Fontes</span>
                        </Button>
                        <Button onClick={() => setShowAddModal(true)} className="flex items-center gap-2">
                            <Plus size={16} />
                            <span className="hidden sm:inline">Nova Receita</span>
                            <span className="sm:hidden">Nova</span>
                        </Button>
                    </div>
                </div>
            </div>

            {/* Total Summary for the selected period */}
            <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/10 dark:to-emerald-900/10 p-4 rounded-xl border border-green-100 dark:border-green-800/20 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg text-green-700 dark:text-green-300">
                        <DollarSign size={24} />
                    </div>
                    <div>
                        <p className="text-sm font-medium text-green-800 dark:text-green-300">Total Receitas</p>
                        <p className="text-xs text-green-600 dark:text-green-400">
                            Em {months.find(m => m.value === selectedMonth)?.label}/{selectedYear}
                        </p>
                    </div>
                </div>
                <span className="text-3xl font-bold text-green-700 dark:text-green-300">
                    {formatCurrency(viewTotal.toString())}
                </span>
            </div>

            <div className="grid grid-cols-1 gap-6">
                {/* Active Sources */}
                {sources.map((source) => {
                    const sourceIncomes = getIncomesBySource(source.id);
                    // Show source section if created, even if empty, so user can see it exists
                    if (!source.isActive) return null;

                    const totalSourceAmount = sourceIncomes.reduce((sum, income) => sum + Number(income.amount), 0);

                    return (
                        <Card key={source.id} className="overflow-hidden border-l-4" style={{ borderLeftColor: source.color }}>
                            <CardHeader className="bg-muted/20 pb-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div
                                            className="w-10 h-10 rounded-full flex items-center justify-center text-white shadow-sm"
                                            style={{ backgroundColor: source.color }}
                                        >
                                            <User size={20} />
                                        </div>
                                        <div>
                                            <CardTitle className="text-xl">{source.name}</CardTitle>
                                            <div className="flex items-center gap-2 mt-1">
                                                <Badge variant="secondary" className="text-xs" style={{ backgroundColor: `${source.color}20`, color: source.color }}>
                                                    Fonte Ativa
                                                </Badge>
                                                <span className="text-sm text-muted-foreground">
                                                    {sourceIncomes.length} receita(s)
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <span className="text-2xl font-bold" style={{ color: source.color }}>
                                            {formatCurrency(totalSourceAmount.toString())}
                                        </span>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="pt-6">
                                {sourceIncomes.length > 0 ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {sourceIncomes.map((income) => (
                                            <div
                                                key={income.id}
                                                className="group flex flex-col p-4 rounded-xl border bg-card hover:shadow-md transition-all relative"
                                            >
                                                <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity flex gap-2">
                                                    <Button
                                                        variant="outline"
                                                        size="icon"
                                                        className="h-8 w-8 bg-white hover:bg-gray-100"
                                                        onClick={() => setEditingIncome(income)}
                                                    >
                                                        <Pencil size={14} className="text-blue-600" />
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        size="icon"
                                                        className="h-8 w-8 bg-white hover:bg-red-50"
                                                        onClick={() => setDeletingIncome(income)}
                                                    >
                                                        <Trash2 size={14} className="text-red-600" />
                                                    </Button>
                                                </div>

                                                <div className="flex-1">
                                                    <h4 className="font-semibold text-lg line-clamp-1 pr-8">{income.description}</h4>
                                                    <div className="mt-2 space-y-1">
                                                        {income.isRecurring ? (
                                                            <Badge variant="outline" className="text-xs font-normal">
                                                                Recorrente (Dia {income.receiptDay})
                                                            </Badge>
                                                        ) : (
                                                            <Badge variant="outline" className="text-xs font-normal">
                                                                Única ({income.date ? (() => {
                                                                    const dateStr = String(income.date).split('T')[0];
                                                                    const [y, m, d] = dateStr.split('-').map(Number);
                                                                    return new Date(y, m - 1, d).toLocaleDateString('pt-BR');
                                                                })() : 'N/A'})
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="mt-4 pt-3 border-t flex items-center justify-between">
                                                    <span className="text-xs text-muted-foreground">Valor mensal</span>
                                                    <span className="text-lg font-bold" style={{ color: source.color }}>
                                                        {formatCurrency(income.amount)}
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-center py-8 text-muted-foreground bg-muted/10 rounded-lg border-dashed border-2">
                                        <p>Nenhuma receita cadastrada para esta fonte.</p>
                                        <Button variant="link" onClick={() => setShowAddModal(true)}>
                                            Adicionar Receita
                                        </Button>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    );
                })}

                {/* Legacy Incomes */}
                {legacyIncomes.length > 0 && (
                    <Card className="border-l-4 border-gray-400">
                        <CardHeader className="bg-muted/20 pb-4">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 bg-gray-400 rounded-full flex items-center justify-center text-white shadow-sm">
                                        <DollarSign size={20} />
                                    </div>
                                    <div>
                                        <CardTitle className="text-xl">Outras / Antigas</CardTitle>
                                        <CardDescription>Receitas não classificadas</CardDescription>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span className="text-2xl font-bold text-gray-600">
                                        {formatCurrency(legacyIncomes.reduce((sum, i) => sum + Number(i.amount), 0).toString())}
                                    </span>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="pt-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {legacyIncomes.map((income) => (
                                    <div key={income.id} className="group flex flex-col p-4 rounded-xl border bg-card hover:shadow-md transition-all relative">
                                        <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity flex gap-2">
                                            <Button
                                                variant="outline"
                                                size="icon"
                                                className="h-8 w-8 bg-white hover:bg-gray-100"
                                                onClick={() => setEditingIncome(income)}
                                            >
                                                <Pencil size={14} className="text-blue-600" />
                                            </Button>
                                            <Button
                                                variant="outline"
                                                size="icon"
                                                className="h-8 w-8 bg-white hover:bg-red-50"
                                                onClick={() => setDeletingIncome(income)}
                                            >
                                                <Trash2 size={14} className="text-red-600" />
                                            </Button>
                                        </div>

                                        <div className="flex-1">
                                            <h4 className="font-semibold text-lg line-clamp-1">{income.description}</h4>
                                            <div className="mt-1 text-sm text-muted-foreground">{income.source || 'Sem fonte'}</div>
                                        </div>
                                        <div className="mt-4 pt-3 border-t flex items-center justify-between">
                                            <span className="text-xs text-muted-foreground">Valor</span>
                                            <span className="text-lg font-bold text-gray-600">
                                                {formatCurrency(income.amount)}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>
                )
                }
            </div >

            <IncomeSourceManagementModal
                isOpen={showSourcesModal}
                onClose={() => setShowSourcesModal(false)}
                userId={user?.id ? String(user.id) : ""}
            />

            <AddIncomeModal
                isOpen={showAddModal}
                onClose={() => setShowAddModal(false)}
                userId={user?.id ? String(user.id) : ""}
            />

            {
                editingIncome && (
                    <EditIncomeModal
                        isOpen={true}
                        onClose={() => setEditingIncome(null)}
                        income={editingIncome}
                    />
                )
            }
            <AlertDialog open={!!deletingIncome} onOpenChange={(open) => !open && setDeletingIncome(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Excluir Receita</AlertDialogTitle>
                        <AlertDialogDescription>
                            Tem certeza que deseja excluir a receita "{deletingIncome?.description}"? <br />
                            Esta ação não pode ser desfeita e removerá o registro permanentemente do banco de dados.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
                            onClick={() => deletingIncome && deleteIncomeMutation.mutate(deletingIncome.id)}
                        >
                            {deleteIncomeMutation.isPending ? "Excluindo..." : "Sim, Excluir"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div >
    );
}
