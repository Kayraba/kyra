"use server";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { askAssistant, type ChatMessage } from "@/server/assistant";
import { userMessage } from "@/server/errors";

export async function askAction(farmId: string, history: ChatMessage[]): Promise<{ answer?: string; error?: string }> {
  const user = await requireUser();
  try {
    const clean = (Array.isArray(history) ? history : []).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", text: String(m.text ?? "") }) as ChatMessage);
    return { answer: await askAssistant(await getDb(), user.id, farmId, clean) };
  } catch (e) {
    return { error: userMessage(e) };
  }
}
