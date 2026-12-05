import { useState, useRef, useEffect } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Sparkles, Send, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";

interface AIAssistantProps {
  userId: string;
}

export default function AIAssistant({ userId }: AIAssistantProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [userInput, setUserInput] = useState("");
  const [chatMessages, setChatMessages] = useState<Array<{ role: "user" | "model"; content: string }>>([]);
  const [isSending, setIsSending] = useState(false);
  const { toast } = useToast();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [chatMessages, isSending]);

  const handleSendMessage = async () => {
    if (!userInput.trim() || isSending) return;

    const message = userInput.trim();
    setUserInput("");
    setChatMessages((prev) => [...prev, { role: "user", content: message }]);
    setIsSending(true);

    try {
      const res = await apiRequest("POST", "/api/ai-chat", {
        message,
        history: chatMessages,
      });
      const data = await res.json();
      setChatMessages((prev) => [...prev, { role: "model", content: data.response }]);
    } catch (error) {
      toast({
        title: "Erro no chat",
        description: "Não foi possível enviar sua mensagem. Tente novamente.",
        variant: "destructive",
      });
      setChatMessages((prev) => [
        ...prev,
        { role: "model", content: "Ops, deu um cochilo aqui! Tenta mandar de novo 🍼" },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      <div
        className={cn(
          "fixed bottom-20 right-5 w-[min(350px,calc(100vw-2.5rem))] h-[420px] max-h-[calc(100dvh-10.5rem)] bg-[#16092b]/95 backdrop-blur-2xl rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-300 z-[60] transform origin-bottom-right border border-[#d4af37]/40",
          isModalOpen ? "scale-100 opacity-100 translate-y-0" : "scale-95 opacity-0 translate-y-6 pointer-events-none"
        )}
      >
        {/* Header Roxo + Dourado */}
        <div className="bg-gradient-to-r from-[#2c1254] via-[#1f0c3d] to-[#16082c] border-b border-[#d4af37]/35 px-4 py-3 flex items-center justify-between shrink-0 text-white">
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#d4af37]/25 to-[#b8860b]/15 border border-[#d4af37]/45 flex items-center justify-center text-[#f3dc88]">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 border-2 border-[#1f0c3d] rounded-full" />
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-sm leading-tight tracking-wide">Pedrinho 👶</span>
              <span className="text-[10px] text-purple-200/70 font-medium">Consultor Financeiro • Online</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsModalOpen(false)}
            aria-label="Fechar chat"
            className="text-purple-200/75 hover:text-white hover:bg-white/10 rounded-full p-1.5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Chat Area */}
        <div className="flex-1 flex flex-col overflow-hidden relative bg-[#0e051d]/90">
          <ScrollArea className="flex-1 px-3.5 py-3">
            <div className="space-y-3 pb-2">
              <div className="flex justify-start">
                <div className="bg-[#1b0b33]/90 px-3.5 py-2.5 rounded-2xl rounded-tl-sm border border-[#d4af37]/25 text-xs text-purple-100 max-w-[85%] leading-relaxed">
                  Oi! 👶🍼 Pedrinho na área! Pergunta o que quiser sobre as nossas finanças — prometo responder curtinho!
                </div>
              </div>

              {chatMessages.map((msg, i) => (
                <div
                  key={i}
                  className={cn("flex w-full", msg.role === "user" ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "px-3.5 py-2.5 rounded-2xl text-xs max-w-[85%] leading-relaxed whitespace-pre-line",
                      msg.role === "user"
                        ? "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] font-semibold rounded-tr-sm"
                        : "bg-[#1b0b33]/90 text-purple-100 border border-[#d4af37]/25 rounded-tl-sm"
                    )}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {isSending && (
                <div className="flex justify-start">
                  <div className="bg-[#1b0b33]/90 px-3.5 py-2.5 rounded-2xl rounded-tl-sm border border-[#d4af37]/25 flex items-center gap-1">
                    <div className="w-1.5 h-1.5 bg-[#f3dc88] rounded-full animate-bounce [animation-delay:-0.3s]" />
                    <div className="w-1.5 h-1.5 bg-[#f3dc88] rounded-full animate-bounce [animation-delay:-0.15s]" />
                    <div className="w-1.5 h-1.5 bg-[#f3dc88] rounded-full animate-bounce" />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </ScrollArea>
        </div>

        {/* Footer Input */}
        <div className="px-3 py-2.5 bg-[#16092b] shrink-0 flex items-center gap-2 border-t border-[#d4af37]/25">
          <Input
            placeholder="Pergunte ao Pedrinho..."
            value={userInput}
            onChange={(e) => setUserInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
            className="flex-1 bg-[#0e051d] border-[#d4af37]/25 focus-visible:border-[#d4af37] text-white rounded-xl px-3 h-9 text-xs placeholder:text-purple-300/45"
          />
          <button
            type="button"
            onClick={handleSendMessage}
            disabled={isSending || !userInput.trim()}
            aria-label="Enviar mensagem"
            className="bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] hover:brightness-110 disabled:opacity-40 rounded-xl w-9 h-9 flex items-center justify-center shrink-0 transition-all"
          >
            {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Botão flutuante discreto e elegante */}
      <button
        type="button"
        onClick={() => setIsModalOpen((prev) => !prev)}
        aria-label={isModalOpen ? "Fechar Pedrinho" : "Abrir Pedrinho"}
        title={isModalOpen ? "Fechar Pedrinho" : "Falar com o Pedrinho"}
        className="group/ai fixed bottom-5 right-5 h-12 px-3 rounded-full shadow-[0_6px_22px_rgba(212,175,55,0.3)] z-50 bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] border border-[#f3dc88]/50 font-bold text-xs flex items-center justify-center transition-all duration-300 hover:brightness-110"
        data-testid="button-ai-floating"
      >
        {isModalOpen ? <X className="w-5 h-5 shrink-0" /> : <Sparkles className="w-5 h-5 shrink-0" />}
        <span className="max-w-0 opacity-0 overflow-hidden whitespace-nowrap transition-all duration-300 group-hover/ai:max-w-[120px] group-hover/ai:opacity-100 group-hover/ai:ml-1.5">
          {isModalOpen ? "Fechar" : "Pedrinho"}
        </span>
      </button>
    </>
  );
}
