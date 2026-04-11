import { GoogleGenAI } from "@google/genai";

// DON'T DELETE THIS COMMENT
// Follow these instructions when using this blueprint:
// - Note that the newest Gemini model series is "gemini-2.5-flash" or gemini-2.5-pro"
//   - do not change this unless explicitly requested by the user

// This API key is from Gemini Developer API Key, not vertex AI API Key
const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_STUDIO_API_KEY;
if (!apiKey) {
  console.warn("GEMINI_API_KEY or GOOGLE_AI_STUDIO_API_KEY environment variable is not set. AI features will run in mock mode.");
}

const ai = new GoogleGenAI({ apiKey: apiKey || "mock_key" });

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
  if (!apiKey) {
    return "Estou em modo offline no momento, mas posso te ajudar a analisar seus dados manualmente. O que você gostaria de saber?";
  }

  try {


    const contextPrompt = `
Você é um Consultor Financeiro Particular altamente especializado e amigável.
Você tem acesso aos dados financeiros reais do usuário e deve usá-los para responder de forma PRECISA.
 
Contexto do Usuário (Mês Atual e Futuro):
- Data de Hoje: ${new Date().toLocaleDateString('pt-BR')}
- Renda Mensal Total (Atual): R$ ${data.monthlyIncome.toFixed(2)}
- Detalhe das Rendas (Atual): ${data.incomes ? data.incomes.map(i => `${i.source}: R$ ${i.amount.toFixed(2)}`).join(' | ') : 'N/A'}
- Gastos Mensais (Atual): R$ ${data.monthlyExpenses.toFixed(2)}
- Previsão Janeiro/Próximo Mês: Renda Estimada (R$ ${data.nextMonth?.totalIncome ? data.nextMonth.totalIncome.toFixed(2) : '0.00'}), Gastos Estimados (R$ ${data.nextMonth?.expenses.toFixed(2) || '0.00'}).
- Contas Previstas Janeiro: [${data.nextMonth?.bills.map(b => `${b.name} (R$ ${b.amount.toFixed(2)})`).join(', ') || 'Nenhuma'}]
- Categorias de Gastos: ${data.categories.map(c => `${c.name} (R$ ${c.totalAmount.toFixed(2)})`).join(', ')}
- Todas as Contas do Mês: ${data.bills.map(b => `${b.name} (R$ ${b.amount.toFixed(2)})`).join(', ')}
- Histórico Recente: ${data.history ? data.history.map(h => `${h.month}: Receitas R$ ${h.income.toFixed(2)} | Despesas R$ ${h.expenses.toFixed(2)}`).join(', ') : 'Não disponível'}
 
Regras do Chat:
1. Seja sempre baseado em dados.
2. IMPORTANTE - CONTEXTO: Analise o 'Histórico da Conversa'. Se o usuário perguntar algo vago (ex: "qual o maior?", "e as contas?"), RESPEITE O MÊS/ASSUNTO DA MENSAGEM ANTERIOR (ex: se estavam falando de Janeiro/Próximo mês, use os dados de 'Previsão Janeiro').
3. Se o usuário perguntar explicitamente do mês que vem, olhe em "Previsão Janeiro". Para o mês atual, use os dados padrão.
4. Use um tom profissional, encorajador e empático.
5. Responda sempre em Português do Brasil.
6. NÃO use formatação Markdown (como **negrito**, *itálico*, # titulos). Escreva o texto puro, corrido e natural.
7. Evite listas com marcadores se possível, prefira explicar em parágrafos fluídos.
`;

    // Construct a stateless prompt with full context and history
    // This is often more robust than chat sessions for defined tasks
    const fullPrompt = `
${contextPrompt}

Histórico da Conversa:
${history.map(msg => `${msg.role === 'user' ? 'Usuário' : 'Consultor'}: ${msg.content}`).join('\n')}

Usuário: ${userMessage}
Consultor (Linguagem natural, SEM markdown):`;

    let retries = 0;
    const maxRetries = 3;

    while (retries < maxRetries) {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: fullPrompt
        });
        return response.text || "Desculpe, não consegui gerar uma resposta no momento.";
      } catch (error: any) {
        const isRateLimit = error.status === 429 ||
          error.message?.includes('429') ||
          error.message?.includes('Quota exceeded') ||
          error.message?.includes('RESOURCE_EXHAUSTED');

        if (isRateLimit) {
          retries++;
          if (retries === maxRetries) {
            console.error("Rate limit exceeded after retries:", error);
            return "Estou com um alto volume de processamento no momento. Poderia aguardar alguns instantes e tentar novamente? Estou me recuperando para te atender melhor.";
          }
          // Exponential backoff: 2s, 4s, 8s
          const delay = Math.pow(2, retries) * 2000;
          console.log(`Rate limit hit. Retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
        throw error; // Re-throw other errors
      }
    }
    return "Desculpe, não consegui processar sua solicitação no momento.";
  } catch (error: any) {
    console.error("Error in AI Chat:", error);
    // User-friendly error message instead of raw JSON
    return "Desculpe, enfrentei uma instabilidade técnica momentânea. Por favor, tente perguntar novamente em alguns segundos.";
  }
}

export async function getAIFinancialAdvice(data: FinancialData): Promise<AIResponse> {
  if (!apiKey) {
    return getMockAdvice();
  }

  // Input Data Validation - Now accepts history as valid data source even if current month is empty
  const hasHistory = data.history && data.history.length > 0;
  const hasCurrentData = data.bills.length > 0 || data.categories.length > 0;

  if (!data || (!hasCurrentData && !hasHistory)) {
    console.warn("Insufficient data for AI analysis (No current data AND no history)");
    return getMockAdvice();
  }

  console.log(`Generating AI Advice. History items: ${data.history?.length || 0}, Current Bills: ${data.bills.length}`);

  try {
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

    const systemPrompt = "Você é um consultor financeiro sênior. Seja direto, empático e focado em resultados. Use português do Brasil.";

    const response = await ai.models.generateContent({
      model: "gemini-1.5-flash",
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
      },
      contents: prompt
    });

    try {
      const result = JSON.parse(response.text || "{}");
      if (!result.suggestions || !Array.isArray(result.suggestions)) {
        throw new Error("Invalid AI response format");
      }
      return {
        analysis: result.generalAnalysis || "Análise detalhada concluída com sucesso.",
        suggestions: result.suggestions
      };
    } catch (parseError) {
      console.error("Error parsing AI response:", parseError);
      return getMockAdvice();
    }

  } catch (error) {
    console.error("Error getting AI financial advice:", error);
    return getMockAdvice();
  }
}

export async function analyzeBillPatterns(data: FinancialData): Promise<string> {
  if (!apiKey) {
    return "Seus gastos estão dentro da média familiar. Continue monitorando para identificar oportunidades de economia. (Modo offline)";
  }

  try {
    const prompt = `
Analise rapidamente este padrão de gastos (histórico semestral):
${JSON.stringify(data.history || { income: data.monthlyIncome, expenses: data.monthlyExpenses })}

Responda em PT-BR em 3 frases curtas:
1. Uma observação sobre a tendência (está gastando mais ou menos?).
2. Um alerta sobre a categoria de maior impacto.
3. Uma frase motivacional curta.
`;

    const response = await ai.models.generateContent({
      model: "gemini-1.5-flash",
      contents: prompt
    });

    return response.text || "Análise indisponível no momento.";

  } catch (error) {
    console.error("Error analyzing bill patterns:", error);
    return "Mantenha o controle dos seus gastos para alcançar seus objetivos financeiros.";
  }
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
