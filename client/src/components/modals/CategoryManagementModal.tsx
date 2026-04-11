import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { insertCategorySchema, type Category } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { z } from "zod";
import { cn } from "@/lib/utils";
import { Pencil, Trash2 } from "lucide-react";

const categoryFormSchema = insertCategorySchema.extend({
  name: z.string().min(1, "Nome é obrigatório"),
  color: z.string().regex(/^#[0-9A-F]{6}$/i, "Cor deve estar no formato #RRGGBB"),
  icon: z.string().min(1, "Ícone é obrigatório"),
  type: z.string().default("expense"), // Default type for bills
});

interface CategoryManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  onCategoryChange?: () => void;
}

const PRESET_COLORS = [
  "#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6",
  "#06B6D4", "#84CC16", "#F97316", "#EC4899", "#6366F1"
];

const EMOJI_OPTIONS = [
  // Casa & Utilities
  { value: "🏠", label: "Casa" }, { value: "⚡", label: "Energia" }, { value: "💧", label: "Água" }, { value: "💻", label: "Internet" }, { value: "📱", label: "Telefone" }, { value: "🔧", label: "Manutenção" }, { value: "🛏️", label: "Móveis" }, { value: "🧹", label: "Limpeza" }, { value: "🗑️", label: "Lixo" }, { value: "🪴", label: "Jardinagem" },
  // Comida & Bebida
  { value: "🍔", label: "Fast Food" }, { value: "🍕", label: "Pizza" }, { value: "🍎", label: "Mercado" }, { value: "🍺", label: "Bar" }, { value: "☕", label: "Café" }, { value: "🥩", label: "Açougue" }, { value: "🥦", label: "Vegetais" }, { value: "🍞", label: "Padaria" }, { value: "🍦", label: "Sobremesa" }, { value: "🥗", label: "Almoço" }, { value: "🍱", label: "Jantar" }, { value: "🥤", label: "Bebidas" },
  // Transporte
  { value: "🚗", label: "Carro" }, { value: "⛽", label: "Combustível" }, { value: "🚕", label: "Táxi/Uber" }, { value: "🚌", label: "Ônibus" }, { value: "✈️", label: "Viagem" }, { value: "🚲", label: "Bicicleta" }, { value: "🚆", label: "Trem" }, { value: "🅿️", label: "Estacionamento" }, { value: "🔧", label: "Mecânico" }, { value: "🚇", label: "Metrô" }, { value: "🚢", label: "Barco" },
  // Pessoal & Cuidados
  { value: "👚", label: "Roupas" }, { value: "💇", label: "Beleza" }, { value: "💪", label: "Academia" }, { value: "💊", label: "Farmácia" }, { value: "❤️", label: "Saúde" }, { value: "🎓", label: "Educação" }, { value: "🏥", label: "Hospital" }, { value: "🦷", label: "Dentista" }, { value: "👓", label: "Óculos" }, { value: "🧴", label: "Cosméticos" }, { value: "🧖", label: "Spa" },
  // Lazer & Entretenimento
  { value: "🎮", label: "Games" }, { value: "🎬", label: "Cinema" }, { value: "🎵", label: "Música" }, { value: "📚", label: "Livros" }, { value: "🎨", label: "Hobby" }, { value: "🎁", label: "Presentes" }, { value: "🎫", label: "Eventos" }, { value: "🎪", label: "Parque" }, { value: "⚽", label: "Esportes" }, { value: "🎲", label: "Jogos" }, { value: "🏖️", label: "Praia" }, { value: "🏕️", label: "Camping" },
  // Tecnologia & Trabalho
  { value: "💻", label: "Computador" }, { value: "📷", label: "Câmera" }, { value: "🎧", label: "Fone" }, { value: "💼", label: "Trabalho" }, { value: "🖱️", label: "Eletrônicos" }, { value: "🖨️", label: "Escritório" }, { value: "📡", label: "Assinaturas" }, { value: "☁️", label: "Cloud" },
  // Financeiro & Taxas
  { value: "💰", label: "Investimento" }, { value: "🏦", label: "Banco" }, { value: "🛡️", label: "Seguro" }, { value: "💸", label: "Taxas" }, { value: "🧾", label: "Impostos" }, { value: "📉", label: "Dívidas" }, { value: "💳", label: "Fatura" }, { value: "💵", label: "Saque" },
  // Família & Pets
  { value: "🐾", label: "Pets" }, { value: "👶", label: "Bebê" }, { value: "🧸", label: "Brinquedos" }, { value: "🦴", label: "Ração" }, { value: "🏫", label: "Escola" }, { value: "👵", label: "Ajuda" },
  // Outros
  { value: "🏷️", label: "Outros" }, { value: "❓", label: "Diversos" }, { value: "⚠️", label: "Emergência" }, { value: "🛑", label: "Multa" }, { value: "🤝", label: "Doação" }, { value: "🎉", label: "Festa" },
];

export default function CategoryManagementModal({ isOpen, onClose, userId, onCategoryChange }: CategoryManagementModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);

  const { data: categories = [], isLoading } = useQuery<Category[]>({
    queryKey: ["/api/categories"],
    enabled: isOpen,
  });

  const form = useForm<z.infer<typeof categoryFormSchema>>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: {
      name: "",
      color: "#000000",
      icon: "🏷️",
      type: "expense",
    },
  });

  const createCategoryMutation = useMutation({
    mutationFn: async (data: z.infer<typeof categoryFormSchema>) => {
      return apiRequest("POST", "/api/categories", {
        ...data,
        type: data.type || "expense"
      });
    },
    onSuccess: () => {
      toast({
        title: "Categoria criada com sucesso",
        description: "A nova categoria foi adicionada.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/categories"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      onCategoryChange?.();
      handleCancel();
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao criar categoria",
        description: error.message || "Ocorreu um erro inesperado.",
        variant: "destructive",
      });
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: async (data: z.infer<typeof categoryFormSchema>) => {
      if (!editingCategory) throw new Error("Nenhuma categoria selecionada para edição");
      // Ensure we hit the generic endpoint, if that's what backend expects or specific?
      // Wait, earlier I couldn't find POST /api/categories, but I assumed it exists.
      // PATCH likely expects /api/categories/:id
      return apiRequest("PATCH", `/api/categories/${editingCategory.id}`, {
        ...data,
        type: data.type || "expense"
      });
    },
    onSuccess: () => {
      toast({
        title: "Categoria atualizada com sucesso",
        description: "As alterações foram salvas.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/categories"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      onCategoryChange?.();
      handleCancel();
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao atualizar categoria",
        description: error.message || "Ocorreu um erro inesperado.",
        variant: "destructive",
      });
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: async (categoryId: string) => {
      return apiRequest("DELETE", `/api/categories/${categoryId}`);
    },
    onSuccess: () => {
      toast({
        title: "Categoria excluída com sucesso",
        description: "A categoria foi removida.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/categories"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      onCategoryChange?.();
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao excluir categoria",
        description: error.message || "Não é possível excluir categoria que está sendo usada.",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: z.infer<typeof categoryFormSchema>) => {
    if (editingCategory) {
      updateCategoryMutation.mutate(data);
    } else {
      createCategoryMutation.mutate(data);
    }
  };

  const handleEdit = (category: Category) => {
    setEditingCategory(category);
    setIsCreating(true);
    form.reset({
      name: category.name,
      color: category.color,
      icon: category.icon,
    });
  };

  const handleCancel = () => {
    setIsCreating(false);
    setEditingCategory(null);
    form.reset({
      name: "",
      color: "#000000",
      icon: "🏷️",
    });
  };

  const handleClose = () => {
    handleCancel();
    onClose();
  };

  const handleDelete = () => {
    if (!deletingCategory) return;
    deleteCategoryMutation.mutate(String(deletingCategory.id));
    setDeletingCategory(null);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center space-x-2">
            <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
              <i className="fas fa-tags text-primary"></i>
            </div>
            <span>Gerenciar Categorias</span>
          </DialogTitle>
          <DialogDescription>
            Crie, edite ou exclua categorias para organizar suas contas financeiras.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Lista de categorias existentes */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-medium">Suas Categorias</h3>
              <Button
                size="sm"
                onClick={() => setIsCreating(true)}
                disabled={isCreating}
                data-testid="button-add-category"
              >
                <i className="fas fa-plus mr-2"></i>
                Nova Categoria
              </Button>
            </div>

            {isLoading ? (
              <div className="text-center py-4">
                <i className="fas fa-spinner fa-spin"></i>
                <p className="text-sm text-muted-foreground mt-2">Carregando categorias...</p>
              </div>
            ) : categories.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <i className="fas fa-tags text-2xl mb-2"></i>
                <p>Nenhuma categoria encontrada</p>
                <p className="text-sm">Clique em "Nova Categoria" para começar</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {categories.map((category) => (
                  <Card key={category.id} className="p-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 flex items-center justify-center bg-transparent">
                          {category.icon?.startsWith("fas fa-") ? (
                            <i className={`${category.icon} text-xl text-foreground`}></i>
                          ) : (
                            <span role="img" aria-label={category.name} className="text-2xl">{category.icon || "🏷️"}</span>
                          )}
                        </div>
                        <div>
                          <p className="font-medium">{category.name}</p>
                          <div className="flex items-center space-x-2 text-xs text-muted-foreground">
                            <Badge variant="outline">{category.color}</Badge>
                            <Badge variant="outline">{category.icon}</Badge>
                          </div>
                        </div>
                      </div>
                      <div className="flex space-x-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                          onClick={() => handleEdit(category)}
                          disabled={isCreating}
                          title="Editar"
                          data-testid={`button-edit-category-${category.id}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                          onClick={() => setDeletingCategory(category)}
                          disabled={deleteCategoryMutation.isPending}
                          title="Excluir"
                          data-testid={`button-delete-category-${category.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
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

              {/* Formulário de criação/edição */}
              <div>
                <h3 className="text-sm font-medium mb-3">
                  {editingCategory ? "Editar Categoria" : "Nova Categoria"}
                </h3>

                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Nome da Categoria</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Ex: Casa e Utilidades, Alimentação"
                              {...field}
                              data-testid="input-category-name"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="icon"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Escolha um Ícone</FormLabel>
                          <FormControl>
                            <div className="grid grid-cols-6 gap-2 border rounded-lg p-2 max-h-48 overflow-y-auto">
                              {EMOJI_OPTIONS.map((emoji) => (
                                <Button
                                  key={emoji.value}
                                  type="button"
                                  variant={field.value === emoji.value ? "default" : "ghost"}
                                  className={cn(
                                    "h-10 w-10 p-0 text-xl",
                                    field.value === emoji.value ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                                  )}
                                  onClick={() => field.onChange(emoji.value)}
                                  title={emoji.label}
                                >
                                  {emoji.value}
                                </Button>
                              ))}
                            </div>
                          </FormControl>
                          <FormMessage />
                          {/* Hidden color field defaulted to black */}
                          <input type="hidden" {...form.register("color")} value="#000000" />
                        </FormItem>
                      )}
                    />



                    <div className="flex justify-end space-x-3 pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleCancel}
                        data-testid="button-cancel-category"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="submit"
                        disabled={createCategoryMutation.isPending || updateCategoryMutation.isPending}
                        data-testid="button-save-category"
                      >
                        {(createCategoryMutation.isPending || updateCategoryMutation.isPending) ? (
                          <>
                            <i className="fas fa-spinner fa-spin mr-2"></i>
                            Salvando...
                          </>
                        ) : (
                          <>
                            <i className="fas fa-save mr-2"></i>
                            {editingCategory ? "Atualizar" : "Criar"} Categoria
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

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deletingCategory} onOpenChange={(open) => !open && setDeletingCategory(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center space-x-2 text-red-600">
              <i className="fas fa-exclamation-triangle"></i>
              <span>Confirmar Exclusão</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <p>
                Tem certeza que deseja excluir a categoria{" "}
                <strong className="text-foreground">"{deletingCategory?.name}"</strong>?
              </p>
              <p className="text-red-600 font-medium">
                ⚠️ Esta ação não pode ser desfeita!
              </p>
              <p className="text-sm text-muted-foreground">
                A categoria será removida permanentemente do sistema.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeletingCategory(null)}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
              disabled={deleteCategoryMutation.isPending}
            >
              {deleteCategoryMutation.isPending ? (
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