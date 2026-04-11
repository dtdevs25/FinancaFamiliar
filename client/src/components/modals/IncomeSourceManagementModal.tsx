import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { insertIncomeSourceSchema, type IncomeSource } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input"; // Assuming you have an Input component
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { z } from "zod";

const incomeSourceFormSchema = insertIncomeSourceSchema.extend({
    name: z.string().min(1, "Nome é obrigatório"),
    color: z.string().regex(/^#[0-9A-F]{6}$/i, "Cor deve estar no formato #RRGGBB"),
});

interface IncomeSourceManagementModalProps {
    isOpen: boolean;
    onClose: () => void;
    userId: string;
    onSourceChange?: () => void;
}

const PRESET_COLORS = [
    "#10B981", "#3B82F6", "#F59E0B", "#EF4444", "#8B5CF6",
    "#06B6D4", "#84CC16", "#F97316", "#EC4899", "#6366F1"
];

export default function IncomeSourceManagementModal({ isOpen, onClose, userId, onSourceChange }: IncomeSourceManagementModalProps) {
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const [editingSource, setEditingSource] = useState<IncomeSource | null>(null);
    const [isCreating, setIsCreating] = useState(false);
    const [deletingSource, setDeletingSource] = useState<IncomeSource | null>(null);

    const { data: sources = [], isLoading } = useQuery<IncomeSource[]>({
        queryKey: [`/api/income-sources`],
        enabled: isOpen,
    });

    const form = useForm<z.infer<typeof incomeSourceFormSchema>>({
        resolver: zodResolver(incomeSourceFormSchema),
        defaultValues: {
            name: "",
            color: "#10B981",
            isActive: true,
        },
    });

    const createSourceMutation = useMutation({
        mutationFn: async (data: z.infer<typeof incomeSourceFormSchema>) => {
            // Ensure color is uppercase so regex matches if needed, but usually regex handles case insensitive.
            return apiRequest("POST", "/api/income-sources", data);
        },
        onSuccess: () => {
            toast({
                title: "Fonte de renda criada",
                description: "A nova fonte de renda foi adicionada.",
            });
            queryClient.invalidateQueries({ queryKey: [`/api/income-sources`] });
            queryClient.invalidateQueries({ queryKey: [`/api/dashboard/${userId}`] });
            onSourceChange?.();
            handleCancel();
        },
        onError: (error: any) => {
            toast({
                title: "Erro ao criar fonte",
                description: error.message || "Ocorreu um erro inesperado.",
                variant: "destructive",
            });
        },
    });

    const updateSourceMutation = useMutation({
        mutationFn: async (data: z.infer<typeof incomeSourceFormSchema>) => {
            if (!editingSource) throw new Error("Nenhuma fonte selecionada");
            return apiRequest("PATCH", `/api/income-sources/${editingSource.id}`, data);
        },
        onSuccess: () => {
            toast({
                title: "Fonte atualizada",
                description: "As alterações foram salvas.",
            });
            queryClient.invalidateQueries({ queryKey: [`/api/income-sources`] });
            queryClient.invalidateQueries({ queryKey: [`/api/dashboard/${userId}`] });
            onSourceChange?.();
            handleCancel();
        },
        onError: (error: any) => {
            toast({
                title: "Erro ao atualizar fonte",
                description: error.message || "Ocorreu um erro inesperado.",
                variant: "destructive",
            });
        },
    });

    const deleteSourceMutation = useMutation({
        mutationFn: async (sourceId: number) => {
            return apiRequest("DELETE", `/api/income-sources/${sourceId}`);
        },
        onSuccess: () => {
            toast({
                title: "Fonte excluída",
                description: "A fonte de renda foi removida.",
            });
            queryClient.invalidateQueries({ queryKey: [`/api/income-sources`] });
            queryClient.invalidateQueries({ queryKey: [`/api/dashboard/${userId}`] });
            onSourceChange?.();
        },
        onError: (error: any) => {
            toast({
                title: "Erro ao excluir fonte",
                description: error.message || "Não é possível excluir fonte em uso.",
                variant: "destructive",
            });
        },
    });

    const onSubmit = (data: z.infer<typeof incomeSourceFormSchema>) => {
        if (editingSource) {
            updateSourceMutation.mutate(data);
        } else {
            createSourceMutation.mutate(data);
        }
    };

    const handleEdit = (source: IncomeSource) => {
        setEditingSource(source);
        setIsCreating(true);
        form.reset({
            name: source.name,
            color: source.color,
            isActive: source.isActive ?? true,
        });
    };

    const handleCancel = () => {
        setIsCreating(false);
        setEditingSource(null);
        form.reset({
            name: "",
            color: "#10B981",
            isActive: true,
        });
    };

    const handleClose = () => {
        handleCancel();
        onClose();
    };

    const handleDelete = () => {
        if (!deletingSource) return;
        deleteSourceMutation.mutate(deletingSource.id);
        setDeletingSource(null);
    };

    return (
        <Dialog open={isOpen} onOpenChange={handleClose}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center space-x-2">
                        <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center">
                            <i className="fas fa-wallet text-green-600"></i>
                        </div>
                        <span>Gerenciar Fontes de Renda</span>
                    </DialogTitle>
                    <DialogDescription>
                        Crie, edite ou exclua fontes de renda (ex: Salário, Freelance, Dividendos).
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    {/* List */}
                    <div>
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="text-sm font-medium">Suas Fontes</h3>
                            <Button
                                size="sm"
                                onClick={() => setIsCreating(true)}
                                disabled={isCreating}
                                className="bg-green-600 hover:bg-green-700"
                            >
                                <i className="fas fa-plus mr-2"></i>
                                Nova Fonte
                            </Button>
                        </div>

                        {isLoading ? (
                            <div className="text-center py-4">
                                <i className="fas fa-spinner fa-spin"></i>
                                <p className="text-sm text-muted-foreground mt-2">Carregando...</p>
                            </div>
                        ) : sources.length === 0 ? (
                            <div className="text-center py-8 text-muted-foreground">
                                <i className="fas fa-coins text-2xl mb-2"></i>
                                <p>Nenhuma fonte encontrada</p>
                                <p className="text-sm">Clique em "Nova Fonte" para começar</p>
                            </div>
                        ) : (
                            <div className="space-y-2 max-h-60 overflow-y-auto">
                                {sources.map((source) => (
                                    <Card key={source.id} className="p-3">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center space-x-3">
                                                <div
                                                    className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm"
                                                    style={{ backgroundColor: source.color }}
                                                >
                                                    <i className="fas fa-dollar-sign"></i>
                                                </div>
                                                <div>
                                                    <p className="font-medium">{source.name}</p>
                                                    <div className="flex items-center space-x-2 text-xs text-muted-foreground">
                                                        <Badge variant="outline">{source.color}</Badge>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex space-x-2">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => handleEdit(source)}
                                                    disabled={isCreating}
                                                >
                                                    <i className="fas fa-edit mr-1"></i>
                                                    Editar
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => setDeletingSource(source)}
                                                    disabled={deleteSourceMutation.isPending}
                                                    className="text-red-600 hover:text-red-700 hover:border-red-300"
                                                >
                                                    <i className="fas fa-trash mr-1"></i>
                                                    Excluir
                                                </Button>
                                            </div>
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>

                    {isCreating && (
                        <>
                            <Separator />
                            <div className="bg-slate-50 p-4 rounded-lg">
                                <h3 className="text-sm font-medium mb-3">
                                    {editingSource ? "Editar Fonte" : "Nova Fonte"}
                                </h3>

                                <Form {...form}>
                                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                                        <FormField
                                            control={form.control}
                                            name="name"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>Nome da Fonte</FormLabel>
                                                    <FormControl>
                                                        <Input placeholder="Ex: Salário Mensal, Freelance" {...field} />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />

                                        <FormField
                                            control={form.control}
                                            name="color"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>Cor</FormLabel>
                                                    <div className="space-y-2">
                                                        <div className="flex flex-wrap gap-2">
                                                            {PRESET_COLORS.map((color) => (
                                                                <button
                                                                    key={color}
                                                                    type="button"
                                                                    className={`w-8 h-8 rounded-full border-2 ${field.value === color ? 'border-gray-800' : 'border-gray-300'
                                                                        }`}
                                                                    style={{ backgroundColor: color }}
                                                                    onClick={() => field.onChange(color)}
                                                                />
                                                            ))}
                                                        </div>
                                                        <FormControl>
                                                            <Input placeholder="#10B981" {...field} />
                                                        </FormControl>
                                                    </div>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />

                                        <div className="flex justify-end space-x-3 pt-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={handleCancel}
                                            >
                                                Cancelar
                                            </Button>
                                            <Button
                                                type="submit"
                                                className="bg-green-600 hover:bg-green-700"
                                                disabled={createSourceMutation.isPending || updateSourceMutation.isPending}
                                            >
                                                {(createSourceMutation.isPending || updateSourceMutation.isPending) ? (
                                                    <>
                                                        <i className="fas fa-spinner fa-spin mr-2"></i>
                                                        Salvando...
                                                    </>
                                                ) : (
                                                    <>
                                                        <i className="fas fa-save mr-2"></i>
                                                        {editingSource ? "Atualizar" : "Criar"}
                                                    </>
                                                )}
                                            </Button>
                                        </div>
                                    </form>
                                </Form>
                            </div>
                        </>
                    )}
                </div>
            </DialogContent>

            <AlertDialog open={!!deletingSource} onOpenChange={(open) => !open && setDeletingSource(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center space-x-2 text-red-600">
                            <i className="fas fa-exclamation-triangle"></i>
                            <span>Confirmar Exclusão</span>
                        </AlertDialogTitle>
                        <AlertDialogDescription className="space-y-2">
                            <p>
                                Tem certeza que deseja excluir a fonte{" "}
                                <strong className="text-foreground">"{deletingSource?.name}"</strong>?
                            </p>
                            <p className="text-red-600 font-medium">
                                ⚠️ Esta ação não pode ser desfeita!
                            </p>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={() => setDeletingSource(null)}>
                            Cancelar
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleDelete}
                            className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
                            disabled={deleteSourceMutation.isPending}
                        >
                            {deleteSourceMutation.isPending ? (
                                <>
                                    <i className="fas fa-spinner fa-spin mr-2"></i>
                                    Excluindo...
                                </>
                            ) : (
                                <>
                                    <i className="fas fa-trash mr-2"></i>
                                    Sim, Excluir
                                </>
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Dialog>
    );
}
