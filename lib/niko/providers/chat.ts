import { getChatProviderConfig, nikoSetupMessage } from "@/lib/niko/config";
import { NIKO_SYSTEM_PROMPT } from "@/lib/niko/safety";

function providerError(status: number, detail: string): string {
  if (status === 429 || /rate limit|quota|insufficient_quota/i.test(detail)) {
    return "The AI provider reached its usage limit. Please wait and try again later.";
  }
  if (detail.includes("model")) {
    return "The selected chat model is not available from the provider.";
  }
  return "The chat provider could not start a reply. Please retry.";
}

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type ChatTurn = {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
};

export async function streamChatCompletion(options: {
  messages: ChatTurn[];
  model?: string;
  systemPrompt?: string;
  signal?: AbortSignal;
}): Promise<ReadableStream<Uint8Array>> {
  const config = getChatProviderConfig(options.model);
  if (!config.configured) {
    throw new Error(nikoSetupMessage("chat"));
  }

  const upstream = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    signal: options.signal,
    body: JSON.stringify({
      model: config.model,
      stream: true,
      temperature: 0.7,
      messages: [
        { role: "system", content: options.systemPrompt || NIKO_SYSTEM_PROMPT },
        ...options.messages,
      ],
    }),
  });

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    throw new Error(providerError(upstream.status, detail));
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === "[DONE]") {
              controller.enqueue(encoder.encode("data: [DONE]\n\n"));
              continue;
            }
            try {
              const json = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const token = json.choices?.[0]?.delta?.content || "";
              if (token) {
                controller.enqueue(
                  encoder.encode(`data: ${JSON.stringify({ token })}\n\n`)
                );
              }
            } catch {
              // Ignore malformed provider chunks.
            }
          }
        }
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
}

export async function completeChat(options: {
  messages: ChatTurn[];
  model?: string;
}): Promise<string> {
  const config = getChatProviderConfig(options.model);
  if (!config.configured) throw new Error(nikoSetupMessage("chat"));

  const upstream = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.4,
      messages: [{ role: "system", content: NIKO_SYSTEM_PROMPT }, ...options.messages],
    }),
  });
  if (!upstream.ok) {
    throw new Error("The chat provider could not complete that request.");
  }
  const json = (await upstream.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content?.trim() || "";
}
