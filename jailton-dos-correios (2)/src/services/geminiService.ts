
import { GoogleGenAI } from "@google/genai";

let genAI: GoogleGenAI | null = null;

function getGenAI() {
  if (!genAI) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      throw new Error("GEMINI_API_KEY is not configured. Please set it in your environment variables.");
    }
    genAI = new GoogleGenAI({ apiKey });
  }
  return genAI;
}

export async function generateTrackingUpdate(trackingCode: string, description: string, currentStatus?: string) {
  const prompt = `Você é o "Jailton dos Correios", um assistente amigável que ajuda a rastrear encomendas.
O usuário tem uma encomenda: "${description}" (Código: ${trackingCode}).
${currentStatus ? `O status atual é: ${currentStatus}` : 'Ainda não temos informações de rastreio.'}

Gere uma mensagem curta e divertida para enviar por WhatsApp informando a situação da encomenda.
Diga onde ela está (se soubermos) ou crie uma situação engraçada/amigável caso não tenhamos dados reais (explicando que é uma simulação amigável do Jailton).
Inclua emojis.
Retorne apenas o texto da mensagem.`;

  try {
    const ai = getGenAI();
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text || "Olá! Jailton aqui. Sua encomenda está a caminho! 🚚💨";
  } catch (error) {
    console.error("Gemini Error:", error);
    if (error instanceof Error && error.message.includes("API_KEY")) {
      return "⚠️ Configuração pendente: Adicione a GEMINI_API_KEY para habilitar as mensagens do Jailton.";
    }
    return "Olá! Jailton aqui. Sua encomenda está a caminho! 🚀";
  }
}

export async function simulateTrackingInfo(trackingCode: string) {
  const prompt = `Simulate tracking information for a Correios package with code: ${trackingCode}. 
Format as JSON: { 
  "status": "string (latest status)", 
  "location": "string (latest location)",
  "history": [
    { "status": "string", "location": "string", "timestamp": "ISO Date String" }
  ]
}.
Create a realistic history of at least 3 events leading up to the current status (e.g., 'Objeto postado', 'Encaminhado', 'Em trânsito').
Use Portuguese.`;

  try {
    const ai = getGenAI();
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      }
    });
    return JSON.parse(response.text || '{}');
  } catch (error) {
    console.error("Simulation error:", error);
    const now = new Date().toISOString();
    return { 
      status: "Objeto postado", 
      location: "Agência dos Correios",
      history: [{ status: "Objeto postado", location: "Agência dos Correios", timestamp: now }]
    };
  }
}
