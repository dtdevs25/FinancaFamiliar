import { GoogleGenAI } from "@google/genai";
import * as XLSX from "xlsx";

const geminiApiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_STUDIO_API_KEY;
const groqApiKey = process.env.GROQ_API_KEY;
const ai = geminiApiKey ? new GoogleGenAI({ apiKey: geminiApiKey }) : null;

export interface ParsedInvoiceItem {
  name: string;
  amount: number;
  purchaseDate: string | null; // YYYY-MM-DD
  currentInstallment: number;
  totalInstallments: number;
  categoryId: number | null;
}

export interface InvoiceParseInput {
  file?: {
    buffer: Buffer;
    mimeType: string;
    originalName: string;
  };
  rawText?: string;
  categories: Array<{ id: number; name: string }>;
  defaultYear?: number;
}

function buildSystemPrompt(categories: Array<{ id: number; name: string }>, defaultYear: number): string {
  const catList = categories.length > 0
    ? categories.map((c) => `- id ${c.id}: ${c.name}`).join("\n")
    : "- (nenhuma categoria cadastrada)";

  return `Você é um extrator especialista em faturas de cartão de crédito, extratos bancários e comprovantes brasileiros (Itaú, Nubank, Santander, Bradesco, C6, Inter, XP, Caixa, BB, Alelo, Flash, Sodexo, etc.).

Sua tarefa é extrair TODOS os lançamentos de compras/despesas da fatura ou extrato fornecido e retornar APENAS um JSON válido (sem markdown, sem comentários, sem texto fora do JSON).

REGRAS CRÍTICAS:
1. EXTRAIA TODOS os lançamentos cobrados NESTA fatura, incluindo:
   - Compras e saques atuais (à vista e parceladas);
   - Produtos, serviços, seguros, anuidade e tarifas (ex: "Itaú Avisa", "Anuidade", "Seguro");
   - Encargos/juros/multas/IOF cobrados NESTA fatura com valor MAIOR QUE ZERO (ex: "Juros do rotativo", "Juros de mora", "Multa por atraso", "IOF de financiamento" > 0).
2. IGNORE completamente:
   - Pagamentos efetuados da fatura anterior, créditos/estornos negativos (ex: "Pagamento via conta -3.232,37", "PAGAMENTO RECEBIDO");
   - Subtotais, totais e resumos (ex: "Total dos lançamentos", "Total de encargos", "Total desta fatura", "Saldo financiado", "Pagamento mínimo");
   - Seções de "Compras parceladas - próximas faturas" / "Próxima fatura" / "Demais faturas" (são apenas projeções futuras, NÃO são cobranças desta fatura);
   - Linhas com valor 0,00 ou simulações de parcelamento/rotativo.
3. DETECÇÃO DE PARCELAS (MUITO IMPORTANTE):
   - Se a linha indicar parcela como "03/10", "3/10", "PARC 06/09", "Parcela 2 de 5", "02/12", extraia:
     - currentInstallment = número da parcela atual (ex: 3, 6, 2)
     - totalInstallments = total de parcelas (ex: 10, 9, 12)
   - Remova o texto da parcela do campo "name" para ficar limpo (ex: "MERCADO LIVRE 03/10" -> name: "Mercado Livre").
   - Se for compra à vista (sem parcela), use currentInstallment = 1 e totalInstallments = 1.
3. VALOR ("amount"): número positivo decimal (ex: 149.90), correspondente ao valor DESTA parcela/lançamento na fatura (nunca o valor total multiplicado).
4. DATA DA COMPRA ("purchaseDate"): formato "YYYY-MM-DD". Se a fatura só mostrar dia/mês (ex: "15/10" ou "15 OUT"), use o ano ${defaultYear} (ou o ano indicado na própria fatura). Se não houver data, use null.
5. CATEGORIA ("categoryId"): escolha o ID numérico mais adequado da lista abaixo, ou null se não houver boa correspondência:
${catList}

FORMATO DE SAÍDA OBRIGATÓRIO (JSON puro):
{
  "items": [
    {
      "name": "Nome limpo do estabelecimento",
      "amount": 149.90,
      "purchaseDate": "2026-10-15",
      "currentInstallment": 3,
      "totalInstallments": 10,
      "categoryId": 1
    }
  ]
}`;
}

function extractOfxTransactions(ofxText: string): string {
  const blocks = ofxText.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi);
  if (!blocks || blocks.length === 0) return ofxText.slice(0, 40000);
  const lines = blocks.map((block) => {
    const dt = block.match(/<DTPOSTED>(\d{8})/i)?.[1] || "";
    const amt = block.match(/<TRNAMT>([-+]?\d+[.,]?\d*)/i)?.[1] || "";
    const memo = (block.match(/<MEMO>([^<\r\n]+)/i)?.[1] || block.match(/<NAME>([^<\r\n]+)/i)?.[1] || "").trim();
    const formattedDate = dt ? `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}` : "";
    return `${formattedDate} | ${memo} | ${amt}`;
  });
  return lines.join("\n").slice(0, 40000);
}

function extractSpreadsheetText(buffer: Buffer): string {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames.slice(0, 3)) {
    const sheet = wb.Sheets[sheetName];
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
    if (csv.trim()) {
      parts.push(`--- Planilha: ${sheetName} ---\n${csv}`);
    }
  }
  return parts.join("\n\n").slice(0, 45000);
}

function parseJsonResponse(raw: string, validCategoryIds: Set<number>): ParsedInvoiceItem[] {
  let cleaned = raw.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();

  const startObj = cleaned.indexOf("{");
  const startArr = cleaned.indexOf("[");
  if (startObj !== -1 && (startArr === -1 || startObj < startArr)) {
    const endObj = cleaned.lastIndexOf("}");
    if (endObj > startObj) cleaned = cleaned.slice(startObj, endObj + 1);
  } else if (startArr !== -1) {
    const endArr = cleaned.lastIndexOf("]");
    if (endArr > startArr) cleaned = cleaned.slice(startArr, endArr + 1);
  }

  const parsed = JSON.parse(cleaned);
  const rawItems: any[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];

  const result: ParsedInvoiceItem[] = [];
  for (const item of rawItems) {
    const name = String(item?.name || "").trim();
    const amount = Number(
      typeof item?.amount === "string"
        ? item.amount.replace(/[R$\s.]/g, "").replace(",", ".")
        : item?.amount
    );
    if (!name || !isFinite(amount) || amount <= 0) continue;

    let totalInst = Math.round(Number(item?.totalInstallments) || 1);
    let currInst = Math.round(Number(item?.currentInstallment) || 1);
    totalInst = Math.min(Math.max(totalInst, 1), 120);
    currInst = Math.min(Math.max(currInst, 1), totalInst);

    let purchaseDate: string | null = null;
    if (typeof item?.purchaseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.purchaseDate.trim())) {
      purchaseDate = item.purchaseDate.trim();
    }

    const rawCatId = item?.categoryId != null ? Number(item.categoryId) : null;
    const categoryId = rawCatId && validCategoryIds.has(rawCatId) ? rawCatId : null;

    result.push({
      name: name.slice(0, 120),
      amount: Math.round(amount * 100) / 100,
      purchaseDate,
      currentInstallment: currInst,
      totalInstallments: totalInst,
      categoryId,
    });
  }

  return result;
}

async function callGroqText(systemPrompt: string, userText: string): Promise<string> {
  if (!groqApiKey) {
    throw new Error("Nenhuma chave de IA (GEMINI_API_KEY ou GROQ_API_KEY) configurada no servidor.");
  }
  const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${groqApiKey}`,
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userText.slice(0, 35000) },
      ],
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Erro na IA (Groq): ${resp.status} ${errText.slice(0, 200)}`);
  }
  const json = await resp.json() as any;
  return json?.choices?.[0]?.message?.content || '{"items":[]}';
}

export async function parseInvoiceWithAI(input: InvoiceParseInput): Promise<ParsedInvoiceItem[]> {
  const defaultYear = input.defaultYear || new Date().getFullYear();
  const systemPrompt = buildSystemPrompt(input.categories, defaultYear);
  const validCategoryIds = new Set(input.categories.map((c) => c.id));

  // Case 1: Multimodal file (PDF or Image) -> Gemini 2.5 Flash
  if (input.file) {
    const lowerName = input.file.originalName.toLowerCase();
    const mime = (input.file.mimeType || "").toLowerCase();

    const isPdf = mime === "application/pdf" || lowerName.endsWith(".pdf");
    const isImage = mime.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(lowerName);
    const isSpreadsheet = /\.(xlsx|xls|csv)$/i.test(lowerName) || mime.includes("spreadsheet") || mime.includes("excel") || mime === "text/csv";
    const isOfx = lowerName.endsWith(".ofx") || mime.includes("ofx");

    if (isPdf || isImage) {
      if (!ai) {
        throw new Error(
          "Para ler PDF ou imagem de fatura é necessário ter GEMINI_API_KEY configurada. Como alternativa, você pode enviar CSV/Excel ou colar o texto da fatura."
        );
      }

      const resolvedMime = isPdf
        ? "application/pdf"
        : mime.startsWith("image/")
          ? mime
          : lowerName.endsWith(".png")
            ? "image/png"
            : lowerName.endsWith(".webp")
              ? "image/webp"
              : "image/jpeg";

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          {
            role: "user",
            parts: [
              { text: `${systemPrompt}\n\nAnalise o documento anexo e extraia todos os lançamentos em JSON:` },
              {
                inlineData: {
                  mimeType: resolvedMime,
                  data: input.file.buffer.toString("base64"),
                },
              },
            ],
          },
        ],
      });

      const text = response.text || '{"items":[]}';
      return parseJsonResponse(text, validCategoryIds);
    }

    // Spreadsheet / CSV / OFX / TXT -> convert to text and parse
    let extractedText = "";
    if (isSpreadsheet) {
      extractedText = extractSpreadsheetText(input.file.buffer);
    } else if (isOfx) {
      extractedText = extractOfxTransactions(input.file.buffer.toString("utf-8"));
    } else {
      extractedText = input.file.buffer.toString("utf-8").slice(0, 45000);
    }

    if (!extractedText.trim()) {
      throw new Error("O arquivo enviado parece estar vazio.");
    }

    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: `${systemPrompt}\n\nCONTEÚDO DA FATURA / EXTRATO:\n${extractedText}`,
        });
        return parseJsonResponse(response.text || '{"items":[]}', validCategoryIds);
      } catch (err) {
        if (groqApiKey) {
          const groqText = await callGroqText(systemPrompt, extractedText);
          return parseJsonResponse(groqText, validCategoryIds);
        }
        throw err;
      }
    }

    const groqText = await callGroqText(systemPrompt, extractedText);
    return parseJsonResponse(groqText, validCategoryIds);
  }

  // Case 2: Pasted raw text
  const rawText = (input.rawText || "").trim();
  if (!rawText) {
    throw new Error("Envie um arquivo (PDF, imagem, CSV, Excel, OFX) ou cole o texto da fatura.");
  }

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `${systemPrompt}\n\nTEXTO DA FATURA / EXTRATO:\n${rawText.slice(0, 45000)}`,
      });
      return parseJsonResponse(response.text || '{"items":[]}', validCategoryIds);
    } catch (err) {
      if (groqApiKey) {
        const groqText = await callGroqText(systemPrompt, rawText);
        return parseJsonResponse(groqText, validCategoryIds);
      }
      throw err;
    }
  }

  const groqText = await callGroqText(systemPrompt, rawText);
  return parseJsonResponse(groqText, validCategoryIds);
}
