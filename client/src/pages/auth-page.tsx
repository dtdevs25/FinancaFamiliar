import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Mail, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { loginSchema, forgotPasswordSchema, type LoginData, type ForgotPasswordData } from "@shared/schema";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useMutation } from "@tanstack/react-query";

export default function AuthPage() {
  const [, setLocation] = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const { toast } = useToast();
  const { user, loginMutation } = useAuth();

  // Redirect if already authenticated
  useEffect(() => {
    if (user) {
      setLocation("/");
    }
  }, [user, setLocation]);

  const loginForm = useForm<LoginData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const forgotPasswordForm = useForm<ForgotPasswordData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: "",
    },
  });

  const forgotPasswordMutation = useMutation({
    mutationFn: async (data: ForgotPasswordData) => {
      return apiRequest("/api/forgot-password", "POST", data);
    },
    onSuccess: () => {
      toast({
        title: "Email enviado!",
        description: "Se o email existir, você receberá um link para redefinir sua senha",
      });
      setShowForgotPassword(false);
      forgotPasswordForm.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao enviar email",
        description: error.message || "Ocorreu um erro inesperado",
        variant: "destructive",
      });
    },
  });

  const onLogin = async (data: LoginData) => {
    try {
      await loginMutation.mutateAsync(data);
      toast({
        title: "Login realizado com sucesso!",
        description: "Bem-vindo de volta",
      });
      setLocation("/");
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  const onForgotPassword = async (data: ForgotPasswordData) => {
    await forgotPasswordMutation.mutateAsync(data);
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Decorative subtle background element */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-primary/20 rounded-full blur-[120px] opacity-30 pointer-events-none" />
      
      <div className="w-full max-w-[400px] animate-in" style={{ animationDuration: '800ms' }}>
        <Card className="glass border-white/5 shadow-2xl overflow-hidden">
          <CardHeader className="pt-10 pb-6 text-center space-y-6">
            <div className="flex justify-center">
              <img 
                src="/logo/LogoCompleto.png" 
                alt="Santos Finance" 
                className="h-16 w-auto object-contain brightness-110 drop-shadow-lg"
              />
            </div>
          </CardHeader>
          <CardContent className="px-8 pb-10 space-y-6">
            <Form {...loginForm}>
              <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-5">
                <FormField
                  control={loginForm.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Usuário / Email</FormLabel>
                      <FormControl>
                        <div className="relative group">
                          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                          <Input
                            {...field}
                            type="email"
                            placeholder="seu@email.com"
                            className="h-12 pl-11 bg-white/[0.03] border-white/10 hover:border-white/20 focus:border-primary/50 transition-all rounded-xl text-white placeholder:text-muted-foreground/30"
                            data-testid="input-email"
                          />
                        </div>
                      </FormControl>
                      <FormMessage className="text-[10px] uppercase font-bold text-red-400" />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={loginForm.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <div className="flex items-center justify-between ml-1">
                        <FormLabel className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Senha</FormLabel>
                        <button
                          type="button"
                          onClick={() => setShowForgotPassword(true)}
                          className="text-[10px] font-black uppercase tracking-widest text-primary hover:text-primary/80 transition-colors"
                        >
                          Esqueci a Senha
                        </button>
                      </div>
                      <FormControl>
                        <div className="relative group">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                          <Input
                            {...field}
                            type={showPassword ? "text" : "password"}
                            placeholder="••••••••"
                            className="h-12 pl-11 pr-11 bg-white/[0.03] border-white/10 hover:border-white/20 focus:border-primary/50 transition-all rounded-xl text-white placeholder:text-muted-foreground/30"
                            data-testid="input-password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground hover:text-white transition-colors"
                          >
                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage className="text-[10px] uppercase font-bold text-red-400" />
                    </FormItem>
                  )}
                />

                <Button 
                  type="submit" 
                  className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-black uppercase tracking-widest rounded-xl shadow-lg shadow-primary/20 transition-all active:scale-[0.98] mt-2" 
                  disabled={loginMutation.isPending}
                  data-testid="button-login"
                >
                  {loginMutation.isPending ? "Autenticando..." : "Entrar"}
                </Button>
              </form>
            </Form>

            <Dialog open={showForgotPassword} onOpenChange={setShowForgotPassword}>
              <DialogContent className="glass border-white/10 max-w-sm rounded-2xl shadow-2xl">
                <DialogHeader className="space-y-2">
                  <DialogTitle className="text-xl font-black text-white uppercase tracking-wider">Recuperar Senha</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Enviaremos um link de redefinição para o seu e-mail cadastrado.
                  </DialogDescription>
                </DialogHeader>
                <Form {...forgotPasswordForm}>
                  <form onSubmit={forgotPasswordForm.handleSubmit(onForgotPassword)} className="space-y-4 pt-4">
                    <FormField
                      control={forgotPasswordForm.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <div className="relative group">
                              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                              <Input
                                {...field}
                                type="email"
                                placeholder="seu@email.com"
                                className="h-11 pl-11 bg-white/5 border-white/10 rounded-xl text-white focus:border-primary/50"
                              />
                            </div>
                          </FormControl>
                          <FormMessage className="text-[10px] uppercase font-bold text-red-400" />
                        </FormItem>
                      )}
                    />
                    <div className="flex gap-3 pt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setShowForgotPassword(false)}
                        className="flex-1 h-11 text-muted-foreground hover:text-white hover:bg-white/5 font-bold text-xs uppercase tracking-widest rounded-xl"
                      >
                        Voltar
                      </Button>
                      <Button 
                        type="submit" 
                        className="flex-1 h-11 bg-primary font-black text-xs uppercase tracking-widest rounded-xl" 
                        disabled={forgotPasswordMutation.isPending}
                      >
                        {forgotPasswordMutation.isPending ? "Enviando..." : "Enviar Link"}
                      </Button>
                    </div>
                  </form>
                </Form>
              </DialogContent>
            </Dialog>
          </CardContent>
          
          <div className="py-4 text-center border-t border-white/5 bg-white/[0.01]">
             <p className="text-[9px] font-bold text-muted-foreground/40 uppercase tracking-[0.2em]">Santos Finance • Sistema de Gestão Privada</p>
          </div>
        </Card>
      </div>
    </div>
  );
}