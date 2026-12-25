export type NicoSearchHit = { title: string; url: string; snippet: string };

function clean(value: string) {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

async function wikipediaSearch(query: string): Promise<NicoSearchHit[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=opensearch&limit=5&namespace=0&format=json&search=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) return [];
  const data = (await res.json()) as [string, string[], string[], string[]];
  return (data[1] || []).map((title, index) => ({
    title,
    url: data[3]?.[index] || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    snippet: data[2]?.[index] || "",
  })).filter((hit) => hit.url.startsWith("http"));
}

async function duckDuckGoSearch(query: string): Promise<NicoSearchHit[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string; Topics?: Array<{ Text?: string; FirstURL?: string }> }>;
  };
  const hits: NicoSearchHit[] = [];
  if (data.AbstractURL && data.AbstractText) {
    hits.push({
      title: data.Heading || query,
      url: data.AbstractURL,
      snippet: data.AbstractText,
    });
  }
  for (const topic of data.RelatedTopics || []) {
    if (topic.FirstURL && topic.Text) {
      hits.push({ title: clean(topic.Text).slice(0, 80), url: topic.FirstURL, snippet: clean(topic.Text) });
    }
    for (const nested of topic.Topics || []) {
      if (nested.FirstURL && nested.Text) {
        hits.push({ title: clean(nested.Text).slice(0, 80), url: nested.FirstURL, snippet: clean(nested.Text) });
      }
    }
  }
  return hits.filter((hit) => hit.url.startsWith("http")).slice(0, 6);
}

export async function searchWeb(query: string): Promise<NicoSearchHit[]> {
  const q = query.trim().slice(0, 200);
  if (!q) return [];
  const [wiki, duck] = await Promise.all([
    wikipediaSearch(q).catch(() => []),
    duckDuckGoSearch(q).catch(() => []),
  ]);
  const seen = new Set<string>();
  const hits: NicoSearchHit[] = [];
  for (const hit of [...duck, ...wiki]) {
    if (seen.has(hit.url)) continue;
    seen.add(hit.url);
    hits.push(hit);
    if (hits.length >= 6) break;
  }
  return hits;
}

export function formatSearchContext(hits: NicoSearchHit[]): string {
  if (!hits.length) {
    return "Web search was requested, but no reliable sources were found. Say that you could not verify current information.";
  }
  return [
    "Use only these retrieved sources for current facts. Cite them as markdown links. Never invent sources.",
    ...hits.map((hit, index) => `${index + 1}. [${hit.title}](${hit.url}) — ${hit.snippet}`),
  ].join("\n");
}
