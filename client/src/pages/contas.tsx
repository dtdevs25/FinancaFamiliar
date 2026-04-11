import { useState } from "react";
import { format } from "date-fns";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Search, Plus, Grid3X3, List, Edit, Calendar, CreditCard, Clock, CheckCircle, AlertCircle, Building, Zap, Wifi, Car, Phone, Utensils, ShoppingCart, GraduationCap, Heart, Gamepad2, Home, Wrench, Trash2, X, Filter } from "lucide-react";
import AddBillModal from "@/components/modals/AddBillModal";
import { apiRequest } from "@/lib/queryClient";

export default function ContasPage() {
  const [selectedBill, setSelectedBill] = useState<any>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isUnpayConfirmModalOpen, setIsUnpayConfirmModalOpen] = useState(false);
  const [paymentDate, setPaymentDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentSource, setPaymentSource] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth().toString());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  const [viewMode, setViewMode] = useState<"cards" | "list">("cards");
  const [shouldOpenEditAfterUnpay, setShouldOpenEditAfterUnpay] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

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

  const userId = "default-user-id"; // Em produção, vem do sistema de autenticação

  const { data: bills = [] } = useQuery({
    queryKey: ["/api/bills"],
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["/api/categories"],
  });

  const updateBillMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      return apiRequest("PATCH", `/api/bills/${id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });

      if (shouldOpenEditAfterUnpay) {
        // Abrir modal de edição (Full Edit) após desfazer pagamento
        setShouldOpenEditAfterUnpay(false);
        // selectedBill is already set
        setIsAddModalOpen(true);
        toast({
          title: "Pagamento desfeito",
          description: "A conta voltou para o status pendente e você pode editá-la agora.",
        });
      } else {
        toast({
          title: "Conta atualizada",
          description: "A conta foi atualizada com sucesso!",
        });
      }
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao atualizar a conta. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  const deleteBillMutation = useMutation({
    mutationFn: async (billId: string) => {
      return apiRequest("DELETE", `/api/bills/${billId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      setIsDeleteModalOpen(false);
      setSelectedBill(null);
      toast({
        title: "Conta excluída",
        description: "A conta foi removida permanentemente do sistema.",
      });
    },
    onError: () => {
      toast({
        title: "Erro",
        description: "Erro ao excluir conta. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  // Filtrar contas pelo termo de pesquisa e periodo
  const filteredBills = Array.isArray(bills) ? bills.filter((bill: any) => {
    // Filtro de pesquisa
    const matchesSearch = bill.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      bill.description?.toLowerCase().includes(searchTerm.toLowerCase()) || false;

    if (!matchesSearch) return false;

    // Filtro de data (Mes/Ano)
    if (bill.isRecurring) return true; // Contas recorrentes aparecem em todos os meses

    if (bill.dueDate) {
      // Use string splitting to avoid timezone issues, matching previous logic in this file
      const [yearStr, monthStr] = String(bill.dueDate).split('T')[0].split('-');
      const billYear = parseInt(yearStr);
      const billMonth = parseInt(monthStr) - 1; // 0-indexed to match Select values (0=Jan)

      return billMonth === parseInt(selectedMonth) && billYear === parseInt(selectedYear);
    }

    // Se não for recorrente e não tiver data, mostra (fallback) ou esconde?
    // Assumindo que deve mostrar para não perder dados, ou filtrar se for estrito.
    // Dashboard assume que não mostra se não bater data. Vamos seguir dashboard.
    return false;
  }) : [];

  // Adicionar informações de tipo para todas as contas
  const allBillsWithType = filteredBills.map((bill: any) => ({
    ...bill,
    billType: bill.isRecurring && !bill.installments
      ? 'fixa'
      : bill.installments
        ? 'parcelada'
        : 'avulsa'
  }));

  const getBillTypeInfo = (type: string) => {
    switch (type) {
      case 'fixa':
        return { label: 'Fixa', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400', icon: CreditCard };
      case 'parcelada':
        return { label: 'Parcelada', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/20 dark:text-purple-400', icon: Clock };
      case 'avulsa':
        return { label: 'Avulsa', color: 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400', icon: CheckCircle };
      default:
        return { label: 'Única', color: 'bg-gray-100 text-gray-800 dark:bg-gray-900/20 dark:text-gray-400', icon: AlertCircle };
    }
  };

  // Para compatibilidade com código antigo (remover depois)
  const contasFixas = filteredBills.filter((bill: any) => bill.isRecurring && !bill.installments);
  const contasParceladas = filteredBills.filter((bill: any) => bill.installments);
  const contasAvulsas = filteredBills.filter((bill: any) => !bill.isRecurring && !bill.installments);

  const getCategoryInfo = (categoryId: string) => {
    if (!categories || !Array.isArray(categories)) return { name: "Outros", color: "#6B7280", icon: "fas fa-tag" };
    // Coerce both to string for comparison or number
    return categories.find((cat: any) => String(cat.id) === String(categoryId)) || { name: "Outros", color: "#6B7280", icon: "fas fa-tag" };
  };

  // Função para obter ícone específico baseado no nome da conta
  const getSpecificIcon = (billName: string) => {
    const name = billName ? billName.toLowerCase() : "";

    // Moradia/Imóveis
    if (name.includes('apartamento') || name.includes('aluguel') || name.includes('condomínio')) {
      return Building;
    }
    // Energia
    if (name.includes('cpfl') || name.includes('energia') || name.includes('enel') || name.includes('light')) {
      return Zap;
    }
    // Internet/Telecomunicações
    if (name.includes('internet') || name.includes('vivo') || name.includes('claro') || name.includes('tim') || name.includes('oi')) {
      return Wifi;
    }
    // Telefone
    if (name.includes('telefone') || name.includes('celular')) {
      return Phone;
    }
    // Veículo
    if (name.includes('carro') || name.includes('moto') || name.includes('ipva') || name.includes('seguro auto')) {
      return Car;
    }
    // Alimentação
    if (name.includes('supermercado') || name.includes('alimentação') || name.includes('comida')) {
      return Utensils;
    }
    // Compras
    if (name.includes('cartão') && (name.includes('crédito') || name.includes('débito'))) {
      return CreditCard;
    }
    // Educação
    if (name.includes('escola') || name.includes('curso') || name.includes('faculdade') || name.includes('educação')) {
      return GraduationCap;
    }
    // Saúde
    if (name.includes('plano') && name.includes('saúde') || name.includes('médico') || name.includes('hospital')) {
      return Heart;
    }
    // Lazer/Entretenimento
    if (name.includes('netflix') || name.includes('spotify') || name.includes('steam') || name.includes('jogo')) {
      return Gamepad2;
    }
    // Casa/Utilidades gerais
    if (name.includes('água') || name.includes('gás') || name.includes('limpeza') || name.includes('manutenção')) {
      return Wrench;
    }

    // Padrão - casa
    return Home;
  };

  const handleEditAmount = (bill: any) => {
    setSelectedBill(bill);
    // Directly open the full edit modal (reusing AddBillModal)
    setIsAddModalOpen(true);
  };

  const handleTogglePayment = (checked: boolean, bill: any) => {
    if (checked) {
      // Se está marcando como pago, abrir modal para capturar detalhes
      setSelectedBill(bill);
      setPaymentDate(new Date().toISOString().split('T')[0]); // Data de hoje
      setIsPaymentModalOpen(true);
    } else {
      // Se está desmarcando como pago, mostrar confirmação primeiro
      setSelectedBill(bill);
      setIsUnpayConfirmModalOpen(true);
    }
  };

  const handleUnpayConfirm = () => {
    if (selectedBill) {
      // Definir flag para abrir modal de edição após o sucesso da mutation
      setShouldOpenEditAfterUnpay(true);

      updateBillMutation.mutate({
        id: selectedBill.id,
        data: {
          isPaid: false,
          paymentDate: null,
          paymentMethod: null,
          paymentSource: null
        }
      });

      setIsUnpayConfirmModalOpen(false);
    }
  };

  const handleSavePayment = () => {
    if (selectedBill && paymentDate && paymentMethod) {
      updateBillMutation.mutate({
        id: selectedBill.id,
        data: {
          isPaid: true,
          paymentDate,
          paymentMethod,
          paymentSource: paymentSource || undefined
        }
      });

      // Limpar modal
      setIsPaymentModalOpen(false);
      setSelectedBill(null);
      setPaymentDate("");
      setPaymentMethod("");
      setPaymentSource("");
    }
  };

  const handleDeleteClick = (bill: any) => {
    setSelectedBill(bill);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteConfirm = () => {
    if (selectedBill) {
      deleteBillMutation.mutate(selectedBill.id);
    }
  };

  const BillCard = ({ bill }: { bill: any }) => {
    const category = getCategoryInfo(bill.categoryId);
    const typeInfo = getBillTypeInfo(bill.billType);
    const TypeIcon = typeInfo.icon;

    // Formatar data: se tiver dueDate, usa ela; senão usa dueDay/Mês atual
    // Formatar data com segurança para evitar problemas de timezone (UTC vs Local)
    const dueDateDisplay = bill.dueDate
      ? (() => {
        // Garante que pegamos a parte da data YYYY-MM-DD sem converter para timestamp UTC
        const [year, month, day] = String(bill.dueDate).split('T')[0].split('-');
        return `${day}/${month}/${year}`;
      })()
      : `Dia ${bill.dueDay}`;

    if (viewMode === "list") {
      return (
        <div className="flex items-center justify-between p-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors duration-200" data-testid={`bill-${bill.id}`}>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: category.color }}>
              {(() => {
                const SpecificIcon = getSpecificIcon(bill.name);
                return <SpecificIcon className="w-5 h-5 text-white" />;
              })()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-medium text-gray-900 dark:text-white">{bill.name}</span>
                <Badge className={`${typeInfo.color} text-xs`}>
                  {typeInfo.label}
                </Badge>
                {bill.isPaid && (
                  <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300">
                    ✓ Pago
                  </Badge>
                )}
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">{bill.description}</p>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            <div className="text-right">
              <div className="font-semibold text-gray-900 dark:text-white">R$ {parseFloat(bill.amount).toFixed(2)}</div>
              <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
                <Calendar size={10} /> {dueDateDisplay}
              </div>
            </div>
            <div className="flex items-center space-x-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleEditAmount(bill)}
                className="text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                data-testid={`edit-${bill.id}`}
              >
                <Edit size={14} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleDeleteClick(bill)}
                className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-200"
                data-testid={`delete-${bill.id}`}
              >
                <Trash2 size={14} />
              </Button>
              <div className="w-px h-6 bg-gray-300 dark:bg-gray-600"></div>
              <Switch
                checked={bill.isPaid}
                onCheckedChange={(checked) => handleTogglePayment(checked, bill)}
                data-testid={`toggle-${bill.id}`}
              />
            </div>
          </div>
        </div>
      );
    }

    return (
      <Card className={`group relative overflow-hidden transition-all duration-300 hover:shadow-xl hover:-translate-y-1 ${bill.isPaid
        ? 'bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950/50 dark:to-emerald-950/50 border-green-200 dark:border-green-800'
        : 'bg-gradient-to-br from-white to-gray-50/50 dark:from-gray-800 dark:to-gray-850 border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-600'
        }`} data-testid={`bill-card-${bill.id}`}>

        {/* Status ribbon */}
        {bill.isPaid && (
          <div className="absolute top-0 right-0 w-0 h-0 border-l-[40px] border-l-transparent border-t-[40px] border-t-green-500">
            <CheckCircle className="absolute -top-8 -right-1 w-4 h-4 text-white drop-shadow-sm" />
          </div>
        )}

        <CardHeader className="pb-4">
          {/* Header with gradient background */}
          <div className={`absolute inset-x-0 top-0 h-20 opacity-60 ${bill.isPaid
            ? 'bg-gradient-to-r from-green-100 to-emerald-100 dark:from-green-900/30 dark:to-emerald-900/30'
            : 'bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20'
            }`}></div>

          <div className="relative z-10 flex items-start justify-between">
            <div className="flex items-start space-x-4">
              {/* Enhanced icon with shadow and glow effect */}
              <div className="relative group-hover:scale-105 transition-transform duration-200">
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg group-hover:shadow-xl transition-shadow duration-300"
                  style={{
                    background: `linear-gradient(135deg, ${category.color}, ${category.color}dd)`,
                    boxShadow: `0 4px 12px ${category.color}40`
                  }}
                >
                  {(() => {
                    const SpecificIcon = getSpecificIcon(bill.name);
                    return <SpecificIcon className="w-8 h-8 text-white drop-shadow-sm" />;
                  })()}
                </div>

                {/* Type badge */}
                <div className="absolute -bottom-2 -right-2 group-hover:scale-110 transition-transform duration-200">
                  <div className="p-2 bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-white dark:border-gray-700">
                    <TypeIcon className={`w-4 h-4 ${bill.billType === 'fixa' ? 'text-blue-600' :
                      bill.billType === 'parcelada' ? 'text-purple-600' : 'text-green-600'
                      }`} />
                  </div>
                </div>
              </div>

              <div className="flex-1 pt-1">
                <CardTitle className={`text-xl font-bold mb-1 transition-colors ${bill.isPaid
                  ? 'text-green-900 dark:text-green-100'
                  : 'text-gray-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-300'
                  }`}>
                  {bill.name}
                </CardTitle>
                <CardDescription className={`text-sm leading-relaxed ${bill.isPaid
                  ? 'text-green-700 dark:text-green-300'
                  : 'text-gray-600 dark:text-gray-400'
                  }`}>
                  {bill.description}
                </CardDescription>
              </div>
            </div>

            {/* Enhanced amount display */}
            <div className="text-right">
              <div className={`text-xl font-extrabold mb-1 ${bill.isPaid
                ? 'text-green-700 dark:text-green-300'
                : 'bg-gradient-to-r from-gray-800 to-gray-600 dark:from-white dark:to-gray-300 bg-clip-text text-transparent'
                }`}>
                R$ {parseFloat(bill.amount).toFixed(2).replace('.', ',')}
              </div>
              {bill.installments && (
                <div className="text-xs text-gray-600 dark:text-gray-400 font-medium flex items-center gap-1 justify-end">
                  <div className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-pulse"></div>
                  {bill.currentInstallment}/{bill.totalInstallments} parcelas
                </div>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="relative z-10">
          <div className="flex items-center justify-between mb-4">
            <div className="flex flex-wrap items-center gap-2">
              {/* Enhanced badges */}
              <Badge className={`${typeInfo.color} font-semibold px-3 py-1 shadow-sm`}>
                {typeInfo.label}
                {bill.billType === 'parcelada' && bill.installments && (
                  <span className="ml-1 opacity-80">({bill.currentInstallment}/{bill.totalInstallments})</span>
                )}
              </Badge>

              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge variant="outline" className="bg-white/50 dark:bg-gray-800/50 backdrop-blur-sm border font-medium px-2 py-1 cursor-help hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                      {category.icon}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{category.name}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>

              <div className={`text-xs font-medium px-3 py-1 rounded-full flex items-center gap-1.5 whitespace-nowrap ${bill.isPaid
                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                : 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                }`}>
                <Calendar size={12} className="flex-shrink-0" />
                <span>{dueDateDisplay.startsWith('Dia') ? `Vence ${dueDateDisplay}` : dueDateDisplay}</span>
              </div>

              {bill.isRecurring && (
                <Badge variant="outline" className="border-orange-300 dark:border-orange-600 text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/30">
                  🔄 Recorrente
                </Badge>
              )}
            </div>
          </div>

          {/* Enhanced action buttons */}
          <div className="space-y-4 pt-4 border-t border-gray-100/60 dark:border-gray-700/60">
            {/* Status and Switch Row */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-semibold ${bill.isPaid
                  ? 'text-green-700 dark:text-green-300'
                  : 'text-gray-600 dark:text-gray-400'
                  }`}>
                  {bill.isPaid ? '✓ Pago' : 'Pendente'}
                </span>

                {bill.isPaid && bill.paymentDate && (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="text-xs text-muted-foreground bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded cursor-help">
                          {(() => {
                            // Formatar data de pagamento com segurança (YYYY-MM-DD -> DD/MM/YYYY)
                            const [year, month, day] = String(bill.paymentDate).split('T')[0].split('-');
                            return `${day}/${month}/${year}`;
                          })()}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        <div className="space-y-1">
                          <p className="font-semibold text-xs">Detalhes do Pagamento</p>
                          {bill.paymentMethod && (
                            <div className="flex items-center gap-1.5 text-xs">
                              <CreditCard size={12} className="text-blue-500" />
                              <span>
                                {bill.paymentMethod === 'credit_card' ? 'Cartão de Crédito' :
                                  bill.paymentMethod === 'debit_card' ? 'Cartão de Débito' :
                                    bill.paymentMethod === 'pix' ? 'PIX' :
                                      bill.paymentMethod === 'money' ? 'Dinheiro' :
                                        bill.paymentMethod === 'bank_transfer' ? 'Transferência' :
                                          bill.paymentMethod}
                              </span>
                            </div>
                          )}
                          {bill.paymentSource && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span>Origem: {bill.paymentSource}</span>
                            </div>
                          )}
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}
              </div>
              <Switch
                checked={bill.isPaid}
                onCheckedChange={(checked) => handleTogglePayment(checked, bill)}
                className={`${bill.isPaid
                  ? 'data-[state=checked]:bg-green-500'
                  : 'data-[state=unchecked]:bg-gray-300 dark:data-[state=unchecked]:bg-gray-600'
                  } transition-colors duration-200`}
                data-testid={`toggle-${bill.id}`}
              />
            </div>

            {/* Action Buttons Row */}
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleEditAmount(bill)}
                className={`flex-1 min-w-[120px] transition-all duration-200 font-medium bg-transparent ${bill.isPaid
                  ? 'text-green-700 dark:text-green-300 border-green-200 hover:border-green-600'
                  : 'text-blue-700 dark:text-blue-300 border-blue-200 hover:border-blue-600'
                  }`}
                data-testid={`edit-${bill.id}`}
              >
                <Edit size={14} className="mr-2" />
                Ajustar Valor
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDeleteClick(bill)}
                className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-200 hover:bg-red-50 dark:hover:bg-red-900/20 hover:border-red-300 dark:hover:border-red-600 group-hover:shadow-md transition-all duration-200 px-3"
                data-testid={`delete-${bill.id}`}
              >
                <Trash2 size={14} />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-6 pt-10 lg:pt-0">
          <div className="space-y-1">
            <h1 className="text-3xl font-black text-foreground tracking-tight">Gerenciar Contas</h1>
            <p className="text-sm text-muted-foreground font-medium">
              Organize suas contas fixas, parceladas e avulsas em um só lugar
            </p>
          </div>
          <Button 
            onClick={() => setIsAddModalOpen(true)} 
            className="h-11 px-6 rounded-full bg-gradient-to-r from-[#0a2342] to-[#1a3a5f] text-white font-black text-[11px] uppercase tracking-widest shadow-xl shadow-blue-900/20 hover:scale-[1.03] hover:shadow-blue-900/30 transition-all duration-300 active:scale-95 flex items-center gap-2 border border-white/10 w-full sm:w-auto justify-center" 
            data-testid="add-bill-button"
          >
            <Plus size={16} strokeWidth={3} />
            Nova Conta
          </Button>
        </div>

        <div className="flex flex-col gap-6 mb-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
              {/* Seletor de Período estalizado */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 w-full sm:w-auto">
                {months.map((m) => (
                  <button
                    key={m.value}
                    onClick={() => setSelectedMonth(m.value)}
                    className={`px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap border shadow-sm ${
                      selectedMonth === m.value 
                      ? 'bg-[#0a2342] text-white border-transparent shadow-blue-900/20' 
                      : 'bg-white/50 dark:bg-white/5 text-muted-foreground border-white/40 hover:bg-white/80 dark:hover:bg-white/10'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger className="h-10 w-[90px] glass rounded-full border-white/40 font-black text-[11px] uppercase tracking-wider justify-center focus:ring-primary/20">
                    <SelectValue placeholder="Ano" />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl border-none shadow-2xl glass">
                    {years.map((year) => (
                      <SelectItem key={year} value={year} className="font-bold text-xs uppercase">
                        {year}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="relative flex-1 sm:w-64">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" size={14} />
                  <Input
                    placeholder="Pesquisar..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="h-10 pl-9 pr-8 glass rounded-full border-white/40 text-xs font-bold placeholder:font-medium focus-visible:ring-primary/20"
                    data-testid="search-bills"
                  />
                  {searchTerm && (
                    <button
                      onClick={() => setSearchTerm("")}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 p-1 glass rounded-full border-white/40 shadow-sm self-end md:self-auto">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setViewMode("cards")}
                className={`h-8 w-8 rounded-full p-0 transition-all ${viewMode === "cards" ? 'bg-[#0a2342] text-white shadow-md' : 'text-muted-foreground hover:bg-black/5'}`}
                data-testid="view-cards"
              >
                <Grid3X3 size={16} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setViewMode("list")}
                className={`h-8 w-8 rounded-full p-0 transition-all ${viewMode === "list" ? 'bg-[#0a2342] text-white shadow-md' : 'text-muted-foreground hover:bg-black/5'}`}
                data-testid="view-list"
              >
                <List size={16} />
              </Button>
            </div>
          </div>
        </div>        <div className="glass rounded-3xl shadow-lg border-white/40 overflow-hidden">
          <div className="bg-gradient-to-r from-[#0a2342]/10 to-[#1a3a5f]/10 dark:from-white/5 dark:to-white/10 px-6 py-5 border-b border-white/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-[#0a2342] dark:text-white uppercase tracking-tight">Todas as Contas</h2>
                <p className="text-xs text-muted-foreground font-black uppercase tracking-widest mt-0.5">
                  {allBillsWithType.length} registros encontrados
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-[#0a2342] text-white font-black text-[10px] uppercase tracking-tighter px-3 py-1 rounded-full shadow-sm">
                  {allBillsWithType.filter(b => b.billType === 'fixa').length} Fixas
                </Badge>
                <Badge className="bg-purple-600 text-white font-black text-[10px] uppercase tracking-tighter px-3 py-1 rounded-full shadow-sm">
                  {allBillsWithType.filter(b => b.billType === 'parcelada').length} Parceladas
                </Badge>
                <Badge className="bg-emerald-600 text-white font-black text-[10px] uppercase tracking-tighter px-3 py-1 rounded-full shadow-sm">
                  {allBillsWithType.filter(b => b.billType === 'avulsa').length} Avulsas
                </Badge>
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-6">
            <div className={viewMode === "cards" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" : "space-y-3"}>
              {allBillsWithType.map((bill: any) => (
                <BillCard key={bill.id} bill={bill} />
              ))}

              {allBillsWithType.length === 0 && (
                <div className="col-span-full flex flex-col items-center justify-center py-20 text-muted-foreground">
                  <div className="w-24 h-24 mb-6 rounded-3xl glass flex items-center justify-center border-white/40 shadow-xl">
                    <Search className="w-10 h-10 text-[#0a2342]/40" />
                  </div>
                  <h3 className="text-xl font-black text-[#0a2342] dark:text-white mb-2 text-center uppercase tracking-tight">
                    Nenhuma conta encontrada
                  </h3>
                  <p className="text-sm text-muted-foreground mb-8 text-center max-w-md font-medium">
                    Não encontramos registros para os filtros selecionados. Tente ajustar sua pesquisa ou mude o período.
                  </p>
                  <Button 
                    onClick={() => setIsAddModalOpen(true)} 
                    className="rounded-full bg-[#0a2342] text-white font-black text-[11px] uppercase tracking-widest px-8"
                  >
                    Adicionar Nova Conta
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal de Edição de Valor */}


        {/* Modal de Detalhes de Pagamento */}
        <Dialog open={isPaymentModalOpen} onOpenChange={setIsPaymentModalOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Registrar Pagamento</DialogTitle>
              <DialogDescription>
                Informe os detalhes do pagamento de <strong>{selectedBill?.name}</strong>
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div>
                <Label htmlFor="payment-date">Data do Pagamento</Label>
                <Input
                  id="payment-date"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  data-testid="input-payment-date"
                />
              </div>

              <div>
                <Label htmlFor="payment-method">Forma de Pagamento</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger data-testid="select-payment-method">
                    <SelectValue placeholder="Selecione a forma de pagamento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pix">PIX</SelectItem>
                    <SelectItem value="debit">Cartão de Débito</SelectItem>
                    <SelectItem value="credit">Cartão de Crédito</SelectItem>
                    <SelectItem value="bank_transfer">Transferência Bancária</SelectItem>
                    <SelectItem value="cash">Dinheiro</SelectItem>
                    <SelectItem value="bank_slip">Boleto</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="payment-source">Origem do Pagamento (opcional)</Label>
                <Input
                  id="payment-source"
                  placeholder="Ex: Cartão de Crédito Dani, Conta Corrente João, etc."
                  value={paymentSource}
                  onChange={(e) => setPaymentSource(e.target.value)}
                  data-testid="input-payment-source"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setIsPaymentModalOpen(false);
                  setSelectedBill(null);
                  setPaymentDate("");
                  setPaymentMethod("");
                  setPaymentSource("");
                }}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleSavePayment}
                disabled={!paymentDate || !paymentMethod || updateBillMutation.isPending}
                data-testid="button-save-payment"
              >
                {updateBillMutation.isPending ? "Salvando..." : "Registrar Pagamento"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Modal de Confirmação para Desfazer Pagamento */}
        <Dialog open={isUnpayConfirmModalOpen} onOpenChange={setIsUnpayConfirmModalOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertCircle className="text-amber-600" size={20} />
                Conta já está paga
              </DialogTitle>
              <DialogDescription>
                A conta "{selectedBill?.name}" está marcada como paga. Para editá-la, é necessário desfazer o pagamento primeiro.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-amber-100 dark:bg-amber-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                    <AlertCircle className="text-amber-600 dark:text-amber-400" size={16} />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-amber-800 dark:text-amber-200 mb-1">
                      Atenção
                    </p>
                    <p className="text-sm text-amber-700 dark:text-amber-300">
                      Ao confirmar, o pagamento será desfeito e a conta voltará para o status pendente. Você poderá então editá-la normalmente.
                    </p>
                  </div>
                </div>
              </div>

              {selectedBill && (
                <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Informações da Conta:</p>
                  <div className="space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Nome:</span>
                      <span className="font-medium">{selectedBill.name}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Valor:</span>
                      <span className="font-medium">R$ {parseFloat(selectedBill.amount).toFixed(2).replace('.', ',')}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Status:</span>
                      <Badge className="bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300">
                        ✓ Pago
                      </Badge>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsUnpayConfirmModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={handleUnpayConfirm}
                disabled={updateBillMutation.isPending}
                className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white"
                data-testid="confirm-unpay-button"
              >
                {updateBillMutation.isPending ? "Processando..." : (
                  <>
                    <AlertCircle size={16} />
                    Desfazer Pagamento
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Modal de Confirmação de Exclusão */}
        <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Trash2 className="text-red-600" size={20} />
                Excluir Conta
              </DialogTitle>
              <DialogDescription>
                Tem certeza que deseja excluir a conta "{selectedBill?.name}"?
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                    <i className="fas fa-exclamation-triangle text-red-600 dark:text-red-400 text-sm"></i>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-red-800 dark:text-red-200 mb-1">
                      Atenção
                    </p>
                    <p className="text-sm text-red-700 dark:text-red-300">
                      Esta operação não poderá ser desfeita. A conta será removida permanentemente do sistema.
                    </p>
                  </div>
                </div>
              </div>

              {selectedBill && (
                <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Informações da Conta:</p>
                  <div className="space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Nome:</span>
                      <span className="font-medium">{selectedBill.name}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Valor:</span>
                      <span className="font-medium">R$ {selectedBill && parseFloat(selectedBill.amount).toFixed(2).replace('.', ',')}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Vencimento:</span>
                      <span className="font-medium">Dia {selectedBill.dueDay}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDeleteModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={handleDeleteConfirm}
                disabled={deleteBillMutation.isPending}
                variant="destructive"
                className="flex items-center gap-2"
                data-testid="confirm-delete-button"
              >
                {deleteBillMutation.isPending ? "Excluindo..." : (
                  <>
                    <Trash2 size={16} />
                    Sim, Excluir
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Modal para Adicionar Nova Conta */}
        {/* Add Bill Modal - Now used for Editing too */}
        <AddBillModal
          isOpen={isAddModalOpen}
          onClose={() => {
            setIsAddModalOpen(false);
            setSelectedBill(null); // Clear selected bill on close
          }}
          categories={Array.isArray(categories) ? categories : []}
          userId={userId}
          billToEdit={selectedBill}
        />
      </div>
    </div>
  );
}