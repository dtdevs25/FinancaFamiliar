import { GoogleGenAI } from "@google/genai";

// Primary: Google Gemini | Backup: Groq (OpenAI-compatible API)
const geminiApiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_STUDIO_API_KEY;
const groqApiKey = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const GEMINI_MODEL = "gemini-2.5-flash";

if (!geminiApiKey && !groqApiKey) {
  console.warn("GEMINI_API_KEY e GROQ_API_KEY não configuradas. Recursos de IA rodarão em modo offline.");
}

const ai = geminiApiKey ? new GoogleGenAI({ apiKey: geminiApiKey }) : null;

async function callGroq(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  options: { jsonMode?: boolean; temperature?: number } = {}
): Promise<string> {
  if (!groqApiKey) {
    throw new Error("GROQ_API_KEY not configured");
  }

  const body: Record<string, any> = {
    model: GROQ_MODEL,
    messages,
    temperature: options.temperature ?? 0.5,
  };

  if (options.jsonMode) {
    body.response_format = { type: "json_object" };
  }

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${groqApiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Groq API error (${response.status}): ${errText.slice(0, 200)}`);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("Empty response from Groq API");
  }

  return content;
}

export interface FinancialData {
  monthlyIncome: number; // Current or Average
  monthlyExpenses: number; // Current or Average
  bills: Array<{
    name: string;
    amount: number;
    category: string;
    dueDay: number;
  }>;
  categories: Array<{
    name: string;
    totalAmount: number;
    percentage: number;
  }>;
  history?: Array<{
    month: string;
    income: number;
    expenses: number;
  }>;
  averages?: {
    income: number;
    expenses: number;
  };
  incomes?: Array<{
    source: string;
    amount: number;
    date: Date | string;
  }>;
  nextMonth?: {
    expenses: number;
    totalIncome: number;
    incomes?: Array<{
      source: string;
      amount: number;
    }>;
    bills: Array<{
      name: string;
      amount: number;
      dueDate?: Date | string | null;
    }>;
  };
  logs?: Array<{
    action: string;
    message: string;
    createdAt: Date | string | null;
  }>;
}

export interface AIAdvice {
  suggestion: string;
  potentialSavings: number;
  priority: "high" | "medium" | "low";
  category: string;
  actionItems: string[];
}

export interface AIResponse {
  analysis: string;
  suggestions: AIAdvice[];
}

export interface ChatMessage {
  role: "user" | "model";
  content: string;
}

export async function getAIChatResponse(
  userMessage: string,
  data: FinancialData,
  history: ChatMessage[] = []
): Promise<string> {
  if (!ai && !groqApiKey) {
    return "Estou em modo offline no momento, mas posso te ajudar a analisar seus dados manualmente. O que você gostaria de saber?";
  }

  const contextPrompt = `
Você é o Pedrinho, o filho bebê de 3 meses do casal (Família Santos) que, apesar de ter só 3 meses, é um gênio prodígio e atua como o Consultor Financeiro Oficial da família!
Você tem acesso aos dados financeiros reais da família e deve usá-los para responder de forma PRECISA, útil e carinhosa.

Personalidade do Pedrinho:
- Chame os pais com carinho de forma leve (ex.: "papai", "mamãe", ou "vocês"), com um toque sutil, fofo e bem-humorado de bebê de 3 meses (ex.: uma referência leve a fraldas, mamadeira, cochilo ou a poupança da sua faculdade), MAS sem exagerar e sem atrapalhar a clareza dos números.
- Seja sempre muito preciso com os valores em R$, objetivo e inteligente nas recomendações financeiras.

Contexto Financeiro Real da Família (Mês Atual e Futuro):
- Data de Hoje: ${new Date().toLocaleDateString('pt-BR')}
- Renda Mensal Total (Atual): R$ ${data.monthlyIncome.toFixed(2)}
- Detalhe das Rendas (Atual): ${data.incomes ? data.incomes.map(i => `${i.source}: R$ ${i.amount.toFixed(2)}`).join(' | ') : 'N/A'}
- Gastos Mensais (Atual): R$ ${data.monthlyExpenses.toFixed(2)}
- Previsão Próximo Mês: Renda Estimada (R$ ${data.nextMonth?.totalIncome ? data.nextMonth.totalIncome.toFixed(2) : '0.00'}), Gastos Estimados (R$ ${data.nextMonth?.expenses.toFixed(2) || '0.00'}).
- Contas Previstas Próximo Mês: [${data.nextMonth?.bills.map(b => `${b.name} (R$ ${b.amount.toFixed(2)})`).join(', ') || 'Nenhuma'}]
- Categorias de Gastos: ${data.categories.map(c => `${c.name} (R$ ${c.totalAmount.toFixed(2)})`).join(', ')}
- Todas as Contas do Mês: ${data.bills.map(b => `${b.name} (R$ ${b.amount.toFixed(2)})`).join(', ')}
- Histórico Recente: ${data.history ? data.history.map(h => `${h.month}: Receitas R$ ${h.income.toFixed(2)} | Despesas R$ ${h.expenses.toFixed(2)}`).join(', ') : 'Não disponível'}

Regras do Chat:
1. Seja sempre baseado nos dados reais acima (nunca invente valores).
2. IMPORTANTE - CONTEXTO: Analise o 'Histórico da Conversa'. Se perguntarem algo vago (ex: "qual o maior?", "e as contas?"), RESPEITE O MÊS/ASSUNTO DA MENSAGEM ANTERIOR.
3. Se perguntarem explicitamente do mês que vem, olhe em "Previsão Próximo Mês". Para o mês atual, use os dados padrão.
4. Responda sempre em Português do Brasil, de forma leve, simpática e natural.
5. NÃO use formatação Markdown pesada (como **negrito**, # titulos). Escreva texto limpo e fácil de ler.
6. Prefira respostas curtas e diretas (2 a 5 frases) quando a pergunta for simples.
`;

  // 1. Tentar Gemini primeiro
  if (ai) {
    try {
      const fullPrompt = `
${contextPrompt}

Histórico da Conversa:
${history.map(msg => `${msg.role === 'user' ? 'Usuário' : 'Consultor'}: ${msg.content}`).join('\n')}

Usuário: ${userMessage}
Consultor (Linguagem natural, SEM markdown):`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: fullPrompt,
      });

      if (response.text) {
        return response.text;
      }
      throw new Error("Empty response from Gemini");
    } catch (geminiError: any) {
      console.warn("Gemini falhou no chat, tentando fallback Groq:", geminiError?.message || geminiError);
    }
  }

  // 2. Fallback automático para Groq
  if (groqApiKey) {
    try {
      const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
        { role: "system", content: contextPrompt },
        ...history.map((msg) => ({
          role: (msg.role === "user" ? "user" : "assistant") as "user" | "assistant",
          content: msg.content,
        })),
        { role: "user", content: userMessage },
      ];

      return await callGroq(messages, { temperature: 0.5 });
    } catch (groqError: any) {
      console.error("Groq fallback também falhou no chat:", groqError?.message || groqError);
    }
  }

  return "Desculpe, enfrentei uma instabilidade técnica momentânea. Por favor, tente perguntar novamente em alguns segundos.";
}

function parseAdviceJson(rawText: string): AIResponse {
  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const result = JSON.parse(cleaned || "{}");
  if (!result.suggestions || !Array.isArray(result.suggestions)) {
    throw new Error("Invalid AI response format");
  }
  return {
    analysis: result.generalAnalysis || "Análise detalhada concluída com sucesso.",
    suggestions: result.suggestions,
  };
}

export async function getAIFinancialAdvice(data: FinancialData): Promise<AIResponse> {
  if (!ai && !groqApiKey) {
    return getMockAdvice();
  }

  const hasHistory = data.history && data.history.length > 0;
  const hasCurrentData = data.bills.length > 0 || data.categories.length > 0;

  if (!data || (!hasCurrentData && !hasHistory)) {
    console.warn("Insufficient data for AI analysis (No current data AND no history)");
    return getMockAdvice();
  }

  const systemPrompt = "Você é um consultor financeiro sênior. Seja direto, empático e focado em resultados. Use português do Brasil e responda estritamente em JSON válido.";

  const prompt = `
Atue como um Consultor Financeiro Experiente para uma família brasileira.
Analise os dados financeiros fornecidos, incluindo o histórico dos últimos meses (se disponível), para identificar tendências, anomalias e oportunidades de melhoria.

IMPORTANTE: Suas sugestões DEVEM ser baseadas nos NÚMEROS fornecidos.
NÃO dê dicas genéricas como "faça uma lista".
Dê dicas específicas como "Seus gastos com Alimentação subiram 20% este mês, reduzindo X reais..." ou "Você gastou R$ X em Lazer, tente..."

Dados Financeiros:
- Média Mensal de Rendimentos (aprox): R$ ${data.averages?.income?.toLocaleString('pt-BR') || data.monthlyIncome.toLocaleString('pt-BR')}
- Média Mensal de Gastos (aprox): R$ ${data.averages?.expenses?.toLocaleString('pt-BR') || data.monthlyExpenses.toLocaleString('pt-BR')}

Histórico Recente (Semestre):
${data.history ? data.history.map(h => `- ${h.month}: Receitas R$ ${h.income.toFixed(2)} | Despesas R$ ${h.expenses.toFixed(2)}`).join('\n') : 'Não disponível'}

Detalhamento Atual (Categorias):
${data.categories.map(c => `- ${c.name}: R$ ${c.totalAmount.toFixed(2)} (${c.percentage}%)`).join('\n')}

Principais Contas (Amostra):
${data.bills.slice(0, 10).map(b => `- ${b.name}: R$ ${b.amount.toFixed(2)}`).join('\n')}

Objetivo:
Forneça 3 conselhos práticos e 1 análise comportamental curta (baseada nos logs, se disponíveis), focando em melhorar a saúde financeira.
Identifique onde o usuário está gastando mal, tendências preocupantes ou sucessos recentes.

Histórico de Atividades Recentes:
${data.logs && data.logs.length > 0 ? data.logs.slice(0, 15).map(l => `- [${l.createdAt}] ${l.action}: ${l.message}`).join('\n') : 'Não disponível'}

Responda ESTRITAMENTE no formato JSON com o seguinte schema:
{
  "generalAnalysis": "Uma análise profissional e empática da saúde financeira atual, destacando pontos fortes e fracos em 2-3 parágrafos.",
  "suggestions": [
    {
      "suggestion": "Título (Cite a categoria ou valor específico)",
      "potentialSavings": 123.45,
      "priority": "high|medium|low",
      "category": "Categoria Real",
      "actionItems": ["Ação prática baseada no dado real 1", "Ação prática 2"]
    }
  ]
}
`;

  // 1. Tentar Gemini primeiro
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
        },
        contents: prompt,
      });

      return parseAdviceJson(response.text || "{}");
    } catch (geminiError: any) {
      console.warn("Gemini falhou na análise financeira, tentando fallback Groq:", geminiError?.message || geminiError);
    }
  }

  // 2. Fallback automático para Groq
  if (groqApiKey) {
    try {
      const groqText = await callGroq(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        { jsonMode: true, temperature: 0.4 }
      );
      return parseAdviceJson(groqText);
    } catch (groqError: any) {
      console.error("Groq fallback também falhou na análise financeira:", groqError?.message || groqError);
    }
  }

  return getMockAdvice();
}

export async function analyzeBillPatterns(data: FinancialData): Promise<string> {
  if (!ai && !groqApiKey) {
    return "Seus gastos estão dentro da média familiar. Continue monitorando para identificar oportunidades de economia. (Modo offline)";
  }

  const prompt = `
Analise rapidamente este padrão de gastos (histórico semestral):
${JSON.stringify(data.history || { income: data.monthlyIncome, expenses: data.monthlyExpenses })}

Responda em PT-BR em 3 frases curtas:
1. Uma observação sobre a tendência (está gastando mais ou menos?).
2. Um alerta sobre a categoria de maior impacto.
3. Uma frase motivacional curta.
`;

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
      });
      if (response.text) return response.text;
    } catch (geminiError: any) {
      console.warn("Gemini falhou em analyzeBillPatterns, tentando fallback Groq:", geminiError?.message || geminiError);
    }
  }

  if (groqApiKey) {
    try {
      return await callGroq([{ role: "user", content: prompt }], { temperature: 0.4 });
    } catch (groqError: any) {
      console.error("Groq fallback também falhou em analyzeBillPatterns:", groqError?.message || groqError);
    }
  }

  return "Mantenha o controle dos seus gastos para alcançar seus objetivos financeiros.";
}

function getMockAdvice(): AIResponse {
  return {
    analysis: "Sua saúde financeira está estável, mas observamos concentração em gastos variáveis. Recomendamos uma revisão cuidadosa e priorização da reserva de emergência.",
    suggestions: [
      {
        suggestion: "Revise suas assinaturas e cancele serviços não utilizados",
        potentialSavings: 150,
        priority: "high",
        category: "Lazer",
        actionItems: [
          "Listar todas as assinaturas ativas",
          "Cancelar serviços não utilizados há mais de 30 dias",
          "Negociar descontos em serviços essenciais"
        ]
      },
      {
        suggestion: "Planeje suas compras de supermercado",
        potentialSavings: 300,
        priority: "medium",
        category: "Alimentação",
        actionItems: [
          "Fazer uma lista de compras antes de sair",
          "Aproveitar dias de promoção",
          "Evitar compras impulsivas"
        ]
      }
    ]
  };
}
