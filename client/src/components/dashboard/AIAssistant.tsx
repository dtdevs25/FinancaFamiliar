import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { Sparkles, MessageCircle, Send, Loader2, X } from "lucide-react";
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
  const [chatMessages, setChatMessages] = useState<Array<{ role: "user" | "model", content: string }>>([]);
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
    setChatMessages(prev => [...prev, { role: "user", content: message }]);
    setIsSending(true);

    try {
      const res = await apiRequest("POST", "/api/ai-chat", {
        message,
        history: chatMessages
      });
      const data = await res.json();
      setChatMessages(prev => [...prev, { role: "model", content: data.response }]);
    } catch (error) {
      toast({
        title: "Erro no chat",
        description: "Não foi possível enviar sua mensagem. Tente novamente.",
        variant: "destructive"
      });
      setChatMessages(prev => [...prev, { role: "model", content: "Desculpe, tive um problema técnico ao processar sua pergunta." }]);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      <div className={cn(
        "fixed bottom-24 right-6 w-[350px] sm:w-[380px] h-[620px] sm:h-[750px] max-h-[85vh] bg-white dark:bg-gray-950 rounded-3xl shadow-2xl flex flex-col overflow-hidden transition-all duration-300 z-50 transform origin-bottom-right border border-violet-100 dark:border-violet-900 border-2",
        isModalOpen ? "scale-100 opacity-100 translate-y-0" : "scale-90 opacity-0 translate-y-10 pointer-events-none"
      )}>
        {/* Header Style - Stylish Modern Purple */}
        <div className="bg-violet-700 dark:bg-violet-900 p-4 flex items-center justify-between shrink-0 text-white shadow-lg bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-violet-600 to-indigo-700">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-full bg-yellow-400 flex items-center justify-center border-2 border-white/20 shadow-inner">
                <Sparkles className="w-5 h-5 text-violet-800" />
              </div>
              <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-400 border-2 border-violet-700 rounded-full animate-pulse shadow-sm"></span>
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-base leading-none mb-1 tracking-wide">Pedrinho 👶</span>
              <span className="text-[11px] text-violet-100 font-medium opacity-90">Consultor Financeiro • Online</span>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="text-white hover:bg-white/20 rounded-full h-8 w-8 transition-colors"
            onClick={() => setIsModalOpen(false)}
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Chat Area */}
        <div className="flex-1 flex flex-col overflow-hidden relative bg-zinc-50 dark:bg-zinc-950/50">
          {/* Modern Dot Pattern Background */}
          <div className="absolute inset-0 opacity-[0.4] pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(#8b5cf6 0.5px, transparent 0.5px)",
              backgroundSize: "16px 16px"
            }}
          />

          <ScrollArea className="flex-1 p-4 z-10">
            <div className="space-y-4 pb-2">
              {/* Welcome Message */}
              <div className="flex justify-start">
                <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl rounded-tl-none shadow-sm border border-violet-100 dark:border-violet-900/50 text-sm text-gray-700 dark:text-gray-200 max-w-[85%] relative group leading-relaxed">
                  Oi! 👶🍼 Aqui é o Pedrinho, o consultor financeiro de 3 meses da família! Dei uma pausa na mamadeira para analisar os gastos de vocês. Como posso ajudar hoje?
                  <span className="text-[10px] text-gray-400 block mt-2 text-right font-medium">Agora</span>
                </div>
              </div>

              {chatMessages.map((msg, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex w-full",
                    msg.role === "user" ? "justify-end" : "justify-start"
                  )}
                >
                  <div className={cn(
                    "p-4 rounded-2xl text-sm max-w-[85%] relative shadow-sm leading-relaxed",
                    msg.role === "user"
                      ? "bg-yellow-400 text-violet-950 font-medium rounded-tr-none shadow-yellow-100 dark:shadow-none"
                      : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-violet-100 dark:border-violet-900/50 rounded-tl-none"
                  )}>
                    {msg.content}
                  </div>
                </div>
              ))}

              {isSending && (
                <div className="flex justify-start">
                  <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl rounded-tl-none shadow-sm border border-violet-100 dark:border-violet-900/50 text-sm text-gray-400 max-w-[85%] flex items-center gap-2">
                    <div className="flex space-x-1">
                      <div className="w-2 h-2 bg-violet-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                      <div className="w-2 h-2 bg-violet-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                      <div className="w-2 h-2 bg-violet-400 rounded-full animate-bounce"></div>
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </ScrollArea>
        </div>

        {/* Footer Input */}
        <div className="p-4 bg-white dark:bg-gray-950 shrink-0 flex items-center gap-2 z-20 border-t border-violet-50 dark:border-gray-800">
          <Input
            placeholder="Digite aqui..."
            value={userInput}
            onChange={(e) => setUserInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
            className="flex-1 bg-zinc-50 dark:bg-gray-900 border-zinc-200 dark:border-gray-800 rounded-xl px-4 h-11 focus-visible:ring-2 focus-visible:ring-violet-500/20 focus-visible:border-violet-500 transition-all font-medium placeholder:text-gray-400"
          />
          <Button
            onClick={handleSendMessage}
            disabled={isSending || !userInput.trim()}
            className="bg-violet-600 hover:bg-violet-700 text-white rounded-xl w-11 h-11 p-0 shadow-lg shadow-violet-200 dark:shadow-none transition-all active:scale-95"
          >
            {isSending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5 ml-0.5" />}
          </Button>
        </div>
      </div>

      <Button
        onClick={() => setIsModalOpen(!isModalOpen)}
        className={cn(
          "fixed bottom-6 right-6 h-16 w-16 rounded-full shadow-2xl z-50 bg-violet-600 hover:bg-violet-700 text-white p-0 flex items-center justify-center transition-all hover:scale-105 border-4 border-white dark:border-gray-900",
          isModalOpen ? "opacity-0 pointer-events-none rotate-90 scale-50" : "opacity-100 rotate-0"
        )}
        data-testid="button-ai-floating"
      >
        <Sparkles className="w-7 h-7" />
        <span className="sr-only">Abrir Chat</span>
      </Button>

      {isModalOpen && (
        <Button
          onClick={() => setIsModalOpen(false)}
          className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-2xl z-40 bg-gray-500/50 hover:bg-gray-600/50 backdrop-blur-sm text-white p-0 flex items-center justify-center transition-all animate-in fade-in zoom-in"
        >
          <X className="w-6 h-6" />
        </Button>
      )}
    </>
  );
}
