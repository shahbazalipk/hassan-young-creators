import {
  friendlyProviderError,
  getChatProviderConfig,
  nikoSetupMessage,
  providerAuthHeaders,
} from "@/lib/niko/config";
import { NIKO_SYSTEM_PROMPT } from "@/lib/niko/safety";

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type ChatTurn = {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
};

function chatUrl(baseUrl: string, adapter: string) {
  if (adapter === "pollinations-chat") return `${baseUrl.replace(/\/$/, "")}/openai`;
  return `${baseUrl.replace(/\/$/, "")}/chat/completions`;
}

export async function streamChatCompletion(options: {
  messages: ChatTurn[];
  model?: string;
  systemPrompt?: string;
  signal?: AbortSignal;
  retried?: boolean;
}): Promise<ReadableStream<Uint8Array>> {
  const config = await getChatProviderConfig(options.model);
  if (!config.configured) {
    throw new Error(config.setupMessage || nikoSetupMessage("chat"));
  }

  let upstream: Response;
  try {
    upstream = await fetch(chatUrl(config.baseUrl, config.adapter), {
      method: "POST",
      headers: {
        ...providerAuthHeaders(config.apiKey),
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
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (!options.retried) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return streamChatCompletion({ ...options, retried: true });
    }
    throw new Error("Neko AI chat is temporarily unavailable. Please try again in a moment.");
  }

  if (
    !options.retried &&
    (!upstream.ok || !upstream.body) &&
    (upstream.status === 402 || upstream.status === 429 || upstream.status >= 500)
  ) {
    const retryAfter = Number(upstream.headers.get("retry-after") || (upstream.status >= 500 ? "2" : "45"));
    await new Promise((resolve) => setTimeout(resolve, Math.min(50_000, Math.max(1_500, retryAfter * 1000))));
    return streamChatCompletion({ ...options, retried: true });
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    throw new Error(friendlyProviderError(upstream.status, detail, "chat"));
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
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token })}\n\n`));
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
  retried?: boolean;
}): Promise<string> {
  const config = await getChatProviderConfig(options.model);
  if (!config.configured) throw new Error(config.setupMessage || nikoSetupMessage("chat"));

  let upstream: Response;
  try {
    upstream = await fetch(chatUrl(config.baseUrl, config.adapter), {
      method: "POST",
      headers: {
        ...providerAuthHeaders(config.apiKey),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.4,
        messages: [{ role: "system", content: NIKO_SYSTEM_PROMPT }, ...options.messages],
      }),
    });
  } catch {
    if (!options.retried) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return completeChat({ ...options, retried: true });
    }
    throw new Error("Neko AI chat is temporarily unavailable. Please try again in a moment.");
  }
  if (!options.retried && (upstream.status === 402 || upstream.status === 429 || upstream.status >= 500)) {
    const retryAfter = Number(upstream.headers.get("retry-after") || (upstream.status >= 500 ? "2" : "45"));
    await new Promise((resolve) => setTimeout(resolve, Math.min(50_000, Math.max(1_500, retryAfter * 1000))));
    return completeChat({ ...options, retried: true });
  }
  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    throw new Error(friendlyProviderError(upstream.status, detail, "chat"));
  }
  const json = (await upstream.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content?.trim() || "";
}
