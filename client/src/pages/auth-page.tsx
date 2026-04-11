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
    <div className="min-h-screen bg-gradient-to-br from-[#1a365d] via-[#b68d40] to-[#1a365d] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Decorative subtle background overlay */}
      <div className="absolute inset-0 bg-black/20 pointer-events-none" />
      
      <div className="w-full max-w-[400px] animate-in relative z-10" style={{ animationDuration: '800ms' }}>
        <Card className="bg-white border-none shadow-2xl overflow-hidden rounded-3xl">
          <CardHeader className="pt-10 pb-6 text-center space-y-6">
            <div className="flex justify-center">
              <img 
                src="/logo/LogoCompleto.png" 
                alt="Santos Finance" 
                className="h-16 w-auto object-contain drop-shadow-md"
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
                          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-[#b68d40] transition-colors" />
                          <Input
                            {...field}
                            type="email"
                            placeholder="seu@email.com"
                            className="h-12 pl-11 bg-gray-50 border-gray-200 hover:border-[#b68d40]/30 focus:border-[#b68d40] transition-all rounded-xl text-gray-900 placeholder:text-gray-400"
                            data-testid="input-email"
                          />
                        </div>
                      </FormControl>
                      <FormMessage className="text-[10px] uppercase font-bold text-red-500" />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={loginForm.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Senha</FormLabel>
                      <FormControl>
                        <div className="relative group">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-[#b68d40] transition-colors" />
                          <Input
                            {...field}
                            type={showPassword ? "text" : "password"}
                            placeholder="••••••••"
                            className="h-12 pl-11 pr-11 bg-gray-50 border-gray-200 hover:border-[#b68d40]/30 focus:border-[#b68d40] transition-all rounded-xl text-gray-900 placeholder:text-gray-400"
                            data-testid="input-password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 hover:text-gray-600 transition-colors"
                          >
                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage className="text-[10px] uppercase font-bold text-red-500" />
                    </FormItem>
                  )}
                />

                <div className="space-y-4">
                  <Button 
                    type="submit" 
                    className="w-full h-12 bg-[#b68d40] hover:bg-[#a17c38] text-white text-sm font-black uppercase tracking-widest rounded-xl shadow-lg shadow-[#b68d40]/20 transition-all active:scale-[0.98] mt-2" 
                    disabled={loginMutation.isPending}
                    data-testid="button-login"
                  >
                    {loginMutation.isPending ? "Autenticando..." : "Entrar"}
                  </Button>

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setShowForgotPassword(true)}
                      className="text-[11px] font-bold text-muted-foreground hover:text-[#b68d40] transition-colors uppercase tracking-widest"
                    >
                      Esqueci minha senha
                    </button>
                  </div>
                </div>
              </form>
            </Form>

            <Dialog open={showForgotPassword} onOpenChange={setShowForgotPassword}>
              <DialogContent className="bg-white border-none max-w-sm rounded-[2rem] shadow-2xl p-8">
                <DialogHeader className="space-y-3">
                  <DialogTitle className="text-xl font-black text-gray-900 uppercase tracking-tight text-center">Recuperar Senha</DialogTitle>
                  <DialogDescription className="text-sm text-gray-500 text-center leading-relaxed">
                    Enviaremos um link de redefinição para o seu e-mail cadastrado.
                  </DialogDescription>
                </DialogHeader>
                <Form {...forgotPasswordForm}>
                  <form onSubmit={forgotPasswordForm.handleSubmit(onForgotPassword)} className="space-y-5 pt-4">
                    <FormField
                      control={forgotPasswordForm.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <div className="relative group">
                              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 group-focus-within:text-[#b68d40] transition-colors" />
                              <Input
                                {...field}
                                type="email"
                                placeholder="seu@email.com"
                                className="h-12 pl-11 bg-gray-50 border-gray-100 rounded-xl text-gray-900 focus:border-[#b68d40]"
                              />
                            </div>
                          </FormControl>
                          <FormMessage className="text-[10px] uppercase font-bold text-red-500" />
                        </FormItem>
                      )}
                    />
                    <div className="flex flex-col gap-2">
                       <Button 
                        type="submit" 
                        className="w-full h-12 bg-[#b68d40] font-black text-xs uppercase tracking-widest rounded-xl shadow-lg shadow-[#b68d40]/10" 
                        disabled={forgotPasswordMutation.isPending}
                      >
                        {forgotPasswordMutation.isPending ? "Enviando..." : "Enviar Link"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setShowForgotPassword(false)}
                        className="w-full h-12 text-gray-400 hover:text-gray-600 font-bold text-xs uppercase tracking-widest rounded-xl"
                      >
                        Voltar
                      </Button>
                    </div>
                  </form>
                </Form>
              </DialogContent>
            </Dialog>
          </CardContent>
          
          <div className="py-5 text-center bg-gray-50">
             <p className="text-[9px] font-bold text-gray-400 uppercase tracking-[0.2em]">Santos Finance • Gestão Financeira</p>
          </div>
        </Card>
      </div>
    </div>
  );
}