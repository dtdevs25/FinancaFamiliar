import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { resetPasswordSchema, type ResetPasswordData } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useMutation } from "@tanstack/react-query";

const FLOATING_DOLLARS = [
  { left: "5%", size: "text-3xl", duration: "15s", delay: "-2s", opacity: "0.14", sway: "18px", gold: true },
  { left: "11%", size: "text-xl", duration: "19s", delay: "-9s", opacity: "0.10", sway: "-14px", gold: false },
  { left: "17%", size: "text-5xl", duration: "22s", delay: "-5s", opacity: "0.12", sway: "22px", gold: true },
  { left: "23%", size: "text-2xl", duration: "14s", delay: "-11s", opacity: "0.11", sway: "-16px", gold: false },
  { left: "30%", size: "text-4xl", duration: "20s", delay: "-3s", opacity: "0.15", sway: "14px", gold: true },
  { left: "37%", size: "text-xl", duration: "16s", delay: "-13s", opacity: "0.09", sway: "-12px", gold: false },
  { left: "44%", size: "text-3xl", duration: "18s", delay: "-7s", opacity: "0.13", sway: "20px", gold: true },
  { left: "52%", size: "text-5xl", duration: "24s", delay: "-15s", opacity: "0.10", sway: "-18px", gold: false },
  { left: "59%", size: "text-2xl", duration: "15s", delay: "-4s", opacity: "0.14", sway: "16px", gold: true },
  { left: "66%", size: "text-4xl", duration: "21s", delay: "-10s", opacity: "0.12", sway: "-20px", gold: true },
  { left: "73%", size: "text-xl", duration: "13s", delay: "-1s", opacity: "0.10", sway: "12px", gold: false },
  { left: "80%", size: "text-3xl", duration: "17s", delay: "-8s", opacity: "0.15", sway: "-16px", gold: true },
  { left: "87%", size: "text-5xl", duration: "23s", delay: "-14s", opacity: "0.11", sway: "18px", gold: false },
  { left: "93%", size: "text-2xl", duration: "16s", delay: "-6s", opacity: "0.13", sway: "-14px", gold: true },
  { left: "27%", size: "text-2xl", duration: "18s", delay: "-16s", opacity: "0.10", sway: "15px", gold: false },
  { left: "63%", size: "text-3xl", duration: "19s", delay: "-12s", opacity: "0.12", sway: "-15px", gold: true },
];

export default function ResetPasswordPage() {
  const [, setLocation] = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [token, setToken] = useState("");
  const { toast } = useToast();

  const form = useForm<ResetPasswordData & { confirmPassword: string }>({
    resolver: zodResolver(
      resetPasswordSchema
        .extend({
          confirmPassword: resetPasswordSchema.shape.password,
        })
        .refine((data) => data.password === data.confirmPassword, {
          message: "As senhas não coincidem",
          path: ["confirmPassword"],
        })
    ),
    defaultValues: {
      token: "",
      password: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const tokenParam = urlParams.get("token");
    if (tokenParam) {
      setToken(tokenParam);
      form.setValue("token", tokenParam);
    } else {
      toast({
        title: "Link inválido",
        description: "Token de recuperação não encontrado na URL.",
        variant: "destructive",
        duration: 15000,
      });
      setLocation("/auth");
    }
  }, [setLocation, toast, form]);

  const resetPasswordMutation = useMutation({
    mutationFn: async (data: ResetPasswordData) => {
      const res = await apiRequest("POST", "/api/reset-password", data);
      return res.json();
    },
    onSuccess: () => {
      toast({
        title: "Senha redefinida!",
        description: "Sua senha foi alterada com sucesso. Faça login para entrar.",
        duration: 15000,
      });
      setLocation("/auth");
    },
    onError: (error: any) => {
      let friendlyMessage = "Token inválido ou expirado.";
      const raw = typeof error?.message === "string" ? error.message : "";
      const jsonStart = raw.indexOf("{");
      if (jsonStart !== -1) {
        try {
          const parsed = JSON.parse(raw.slice(jsonStart));
          if (parsed?.message) friendlyMessage = parsed.message;
        } catch {
          friendlyMessage = raw;
        }
      } else if (raw) {
        friendlyMessage = raw;
      }

      toast({
        title: "Erro ao redefinir senha",
        description: friendlyMessage,
        variant: "destructive",
        duration: 15000,
      });
    },
  });

  const onResetPassword = async (data: ResetPasswordData & { confirmPassword: string }) => {
    await resetPasswordMutation.mutateAsync({
      token,
      password: data.password,
    });
  };

  return (
    <div
      className="min-h-screen bg-gradient-to-br from-[#0b0518] via-[#1b0c33] to-[#0c1328] flex items-center justify-center p-4 relative overflow-hidden"
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
    >
      {/* Halo luminoso sutil em roxo e dourado */}
      <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-purple-600/20 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-[#d4af37]/15 blur-3xl pointer-events-none" />

      {/* Cifrões translúcidos subindo no fundo */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
        {FLOATING_DOLLARS.map((item, idx) => (
          <span
            key={idx}
            className={`animate-float-dollar absolute top-0 font-bold tracking-tight ${item.size} ${
              item.gold ? "text-[#e5c158]" : "text-purple-200"
            }`}
            style={{
              fontFamily: "'Space Grotesk', sans-serif",
              left: item.left,
              animationDelay: item.delay,
              ["--dollar-duration" as any]: item.duration,
              ["--dollar-opacity" as any]: item.opacity,
              ["--dollar-sway" as any]: item.sway,
            }}
          >
            $
          </span>
        ))}
      </div>

      <div className="w-full max-w-[400px] animate-in relative z-10" style={{ animationDuration: "800ms" }}>
        <Card className="bg-[#1b0b33]/55 backdrop-blur-2xl border border-[#d4af37]/40 shadow-[0_25px_70px_rgba(10,3,24,0.75)] overflow-hidden rounded-3xl relative">
          {/* Filete dourado superior */}
          <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#d4af37]/75 to-transparent" />
          <CardHeader className="pt-10 pb-4 text-center space-y-4">
            <div className="flex justify-center">
              <img
                src="/logo/LogoCompleto.png?v=2"
                alt="Santos Finance"
                className="h-16 w-auto object-contain drop-shadow-[0_4px_14px_rgba(212,175,55,0.28)]"
              />
            </div>
            <div className="space-y-1">
              <h1
                style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                className="text-lg font-bold text-white tracking-tight"
              >
                Nova Senha
              </h1>
              <p className="text-xs text-slate-300">
                Defina uma senha forte para acessar sua conta.
              </p>
            </div>
          </CardHeader>
          <CardContent className="px-8 pb-10 space-y-6">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onResetPassword)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-[11px] font-semibold tracking-wide text-slate-200/90 ml-1">
                        Nova Senha
                      </FormLabel>
                      <FormControl>
                        <div className="relative group">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-[#e5c158] transition-colors" />
                          <Input
                            {...field}
                            type={showPassword ? "text" : "password"}
                            placeholder="••••••••"
                            className="h-12 pl-11 pr-11 bg-white/[0.06] border-white/15 hover:border-[#d4af37]/40 focus:border-[#d4af37] focus:bg-white/[0.09] transition-all rounded-xl text-sm font-medium text-white placeholder:text-slate-400"
                            data-testid="input-new-password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 hover:text-[#e5c158] transition-colors"
                          >
                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage className="text-[11px] font-medium text-rose-400" />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-[11px] font-semibold tracking-wide text-slate-200/90 ml-1">
                        Confirmar Nova Senha
                      </FormLabel>
                      <FormControl>
                        <div className="relative group">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-[#e5c158] transition-colors" />
                          <Input
                            {...field}
                            type={showConfirmPassword ? "text" : "password"}
                            placeholder="••••••••"
                            className="h-12 pl-11 pr-11 bg-white/[0.06] border-white/15 hover:border-[#d4af37]/40 focus:border-[#d4af37] focus:bg-white/[0.09] transition-all rounded-xl text-sm font-medium text-white placeholder:text-slate-400"
                            data-testid="input-confirm-password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 hover:text-[#e5c158] transition-colors"
                          >
                            {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage className="text-[11px] font-medium text-rose-400" />
                    </FormItem>
                  )}
                />

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Mínimo 8 caracteres, com maiúscula, minúscula, número e símbolo (@$!%*?&).
                </p>

                <div className="pt-2">
                  <Button
                    type="submit"
                    style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                    className="w-full h-12 bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#c49622] hover:from-[#c99612] hover:via-[#e5c158] hover:to-[#d4af37] text-[#081326] text-sm font-bold tracking-[0.14em] uppercase rounded-xl shadow-lg shadow-[#d4af37]/25 transition-all active:scale-[0.98]"
                    disabled={resetPasswordMutation.isPending}
                    data-testid="button-reset-password"
                  >
                    {resetPasswordMutation.isPending ? "Salvando..." : "Salvar Nova Senha"}
                  </Button>
                </div>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setLocation("/auth")}
                    className="text-xs font-semibold text-[#e5c158] hover:text-[#f5d97e] transition-colors tracking-wide"
                  >
                    Voltar para o login
                  </button>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
