import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { getBenefitDepositForMonth, type Income, type IncomeSource, type Bill, type Category } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { ExpandButton } from "@/components/ui/expand-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign, Plus, User, Wallet, Pencil, Calendar, X, Trash2, ChevronLeft, ChevronRight, CreditCard } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { apiRequest } from "@/lib/queryClient";
import { formatCurrency } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import IncomeSourceManagementModal from "@/components/modals/IncomeSourceManagementModal";
import AddIncomeModal from "@/components/modals/AddIncomeModal";
import EditIncomeModal from "@/components/modals/EditIncomeModal";
import CreditCardStatementModal from "@/components/modals/CreditCardStatementModal";

export default function IncomePage() {
    const { user } = useAuth();
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const [showSourcesModal, setShowSourcesModal] = useState(false);
    const [showAddModal, setShowAddModal] = useState(false);
    const [editingIncome, setEditingIncome] = useState<Income | null>(null);
    const [deletingIncome, setDeletingIncome] = useState<Income | null>(null);
    const [selectedBenefitCard, setSelectedBenefitCard] = useState<Bill | null>(null);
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

    const { data: allBills = [] } = useQuery<Bill[]>({
        queryKey: [`/api/bills`],
        enabled: !!user,
    });

    const { data: categories = [] } = useQuery<Category[]>({
        queryKey: [`/api/categories`],
        enabled: !!user,
    });

    const benefitCards = useMemo(() => {
        const m = parseInt(selectedMonth);
        const y = parseInt(selectedYear);
        return allBills.filter(
            (b) => b.isCreditCard && b.cardType === "benefit" && getBenefitDepositForMonth(b, m, y) > 0
        );
    }, [allBills, selectedMonth, selectedYear]);

    const benefitCardsTotal = useMemo(() => {
        const m = parseInt(selectedMonth);
        const y = parseInt(selectedYear);
        return benefitCards.reduce((sum, card) => sum + getBenefitDepositForMonth(card, m, y), 0);
    }, [benefitCards, selectedMonth, selectedYear]);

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
    const viewTotal = filteredIncomes.reduce((sum, income) => sum + Number(income.amount), 0) + benefitCardsTotal;
    
    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6 pt-10 lg:pt-0">
                <div className="space-y-1">
                    <h1 className="text-3xl font-black text-foreground tracking-tight">Gerenciar Receitas</h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Cadastre e organize suas fontes de renda
                    </p>
                </div>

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



                        <div className="flex items-center gap-2">
                            <ExpandButton
                                variant="glass"
                                onClick={() => setShowSourcesModal(true)}
                                icon={<Wallet size={16} />}
                                label="Fontes"
                            />
                            <ExpandButton
                                variant="gold"
                                onClick={() => setShowAddModal(true)}
                                icon={<Plus size={18} strokeWidth={2.75} />}
                                label="Nova Receita"
                            />
                        </div>
                    </div>
                </div>

            <div className="space-y-8">
                {/* Total Summary for the selected period */}
                <div className="glass p-5 rounded-3xl border-white/40 shadow-xl flex items-center justify-between overflow-hidden relative">
                    <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 to-green-500"></div>
                    <div className="flex items-center gap-4">
                        <div className="p-3 bg-emerald-500/10 rounded-2xl text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-inner">
                            <DollarSign size={28} />
                        </div>
                        <div>
                            <p className="text-xs font-black uppercase tracking-widest text-[#0a2342] dark:text-emerald-400">Receita Total</p>
                            <p className="text-[10px] text-muted-foreground font-black uppercase tracking-tighter opacity-70">
                                {months.find(m => m.value === selectedMonth)?.label} {selectedYear}
                            </p>
                        </div>
                    </div>
                    <span className="text-4xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
                        {formatCurrency(viewTotal.toString())}
                    </span>
                </div>

                <div className="grid grid-cols-1 gap-8">
                    {/* Cartões Vale / Benefício (VR/VA) que compõem a receita mensal */}
                    {benefitCards.length > 0 && (
                        <Card className="overflow-hidden border border-emerald-400/25 glass rounded-3xl shadow-lg">
                            <CardHeader className="bg-gradient-to-r from-emerald-500/15 to-transparent pb-4 border-b border-white/10">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-4">
                                        <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-white bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg">
                                            <CreditCard size={26} />
                                        </div>
                                        <div>
                                            <CardTitle className="text-xl font-black uppercase tracking-tight text-white">
                                                Cartões Vale / Benefício (VR)
                                            </CardTitle>
                                            <div className="flex items-center gap-2 mt-1">
                                                <Badge variant="secondary" className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                                                    Depósito Mensal
                                                </Badge>
                                                <span className="text-[10px] text-muted-foreground font-black uppercase tracking-tighter">
                                                    {benefitCards.length} {benefitCards.length === 1 ? "cartão" : "cartões"}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <span className="text-2xl font-black tracking-tight text-emerald-400 tabular-nums">
                                            {formatCurrency(benefitCardsTotal.toString())}
                                        </span>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="p-4 sm:p-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {benefitCards.map((card) => {
                                        const monthItems = allBills.filter((item) => {
                                            if (item.parentBillId !== card.id || !item.dueDate) return false;
                                            const [yStr, mStr] = String(item.dueDate).split("T")[0].split("-");
                                            return parseInt(mStr) - 1 === parseInt(selectedMonth) && parseInt(yStr) === parseInt(selectedYear);
                                        });
                                        const spent = monthItems.reduce((s, i) => s + Number(i.amount || 0), 0);
                                        const deposited = getBenefitDepositForMonth(card, parseInt(selectedMonth), parseInt(selectedYear));
                                        const remaining = Math.max(0, deposited - spent);
                                        return (
                                            <div
                                                key={card.id}
                                                className="p-4 rounded-2xl bg-[#100520]/80 border border-emerald-400/25 flex items-center justify-between gap-3"
                                            >
                                                <div className="min-w-0">
                                                    <p className="font-bold text-white text-sm truncate">🍽️ {card.name}</p>
                                                    <p className="text-[11px] text-purple-200/70 mt-0.5 tabular-nums">
                                                        Depósito dia {card.dueDay || 1} • Consumido: {formatCurrency(spent.toString())} •{" "}
                                                        <span className="text-emerald-400 font-bold">Saldo: {formatCurrency(remaining.toString())}</span>
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <span className="font-black text-emerald-400 text-base tabular-nums">
                                                        +{formatCurrency(deposited.toString())}
                                                    </span>
                                                    <ExpandButton
                                                        size="sm"
                                                        variant="success"
                                                        onClick={() => setSelectedBenefitCard(card)}
                                                        icon={<CreditCard size={14} />}
                                                        label={`Extrato (${monthItems.length})`}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {/* Active Sources */}
                    {sources.map((source) => {
                        const sourceIncomes = getIncomesBySource(source.id);
                        // Show source section if created, even if empty, so user can see it exists
                        if (!source.isActive) return null;

                        const totalSourceAmount = sourceIncomes.reduce((sum, income) => sum + Number(income.amount), 0);

                        return (
                            <Card key={source.id} className="overflow-hidden border-none glass rounded-3xl shadow-lg">
                                <CardHeader className="bg-gradient-to-r from-slate-50 to-transparent dark:from-white/5 pb-4 border-b border-white/20">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-4">
                                            <div
                                                className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-xl transition-transform hover:scale-105"
                                                style={{ 
                                                    background: `linear-gradient(135deg, ${source.color}, ${source.color}dd)`,
                                                    boxShadow: `0 8px 16px ${source.color}30`
                                                }}
                                            >
                                                <User size={28} strokeWidth={2.5} />
                                            </div>
                                            <div>
                                                <CardTitle className="text-xl font-black uppercase tracking-tight text-[#0a2342] dark:text-white">{source.name}</CardTitle>
                                                <div className="flex items-center gap-2 mt-1">
                                                    <Badge variant="secondary" className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full" style={{ backgroundColor: `${source.color}20`, color: source.color }}>
                                                        Fonte Ativa
                                                    </Badge>
                                                    <span className="text-[10px] text-muted-foreground font-black uppercase tracking-tighter">
                                                        {sourceIncomes.length} registros
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <span className="text-2xl font-black tracking-tight" style={{ color: source.color }}>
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
                </div>
            </div>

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

            <CreditCardStatementModal
                isOpen={Boolean(selectedBenefitCard)}
                onClose={() => setSelectedBenefitCard(null)}
                cardBill={selectedBenefitCard}
                categories={categories}
                month={parseInt(selectedMonth, 10)}
                year={parseInt(selectedYear, 10)}
            />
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
        </div>
    );
}
