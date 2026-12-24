function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightCode(value: string): string {
  return escapeHtml(value)
    .replace(
      /\b(const|let|var|function|return|if|else|for|while|class|import|from|export|async|await|new|try|catch)\b/g,
      '<span class="nico-kw neko-kw">$1</span>'
    )
    .replace(/(&quot;.*?&quot;|&#39;.*?&#39;)/g, '<span class="nico-str neko-str">$1</span>')
    .replace(/\b(\d+)\b/g, '<span class="nico-num neko-num">$1</span>');
}

function inlineFormat(value: string): string {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>'
    );
}

function renderTable(lines: string[]): string {
  const rows = lines
    .filter((line) => !/^\s*\|?\s*-+/.test(line))
    .map((line) =>
      line
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim())
    );
  if (!rows.length) return "";
  const [head, ...body] = rows;
  return `<table><thead><tr>${head
    .map((cell) => `<th>${inlineFormat(cell)}</th>`)
    .join("")}</tr></thead><tbody>${body
    .map((row) => `<tr>${row.map((cell) => `<td>${inlineFormat(cell)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
}

export function renderMarkdown(source: string): string {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      html.push(`<pre><code class="nico-code neko-code">${highlightCode(code.join("\n"))}</code></pre>`);
      i += 1;
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && /\|?\s*-+/.test(lines[i + 1])) {
      const table = [line, lines[i + 1]];
      i += 2;
      while (i < lines.length && lines[i].includes("|")) {
        table.push(lines[i]);
        i += 1;
      }
      html.push(renderTable(table));
      continue;
    }
    if (/^#{1,3}\s/.test(line)) {
      const level = line.match(/^#+/)?.[0].length || 1;
      html.push(`<h${level}>${inlineFormat(line.replace(/^#{1,3}\s/, ""))}</h${level}>`);
      i += 1;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(`<li>${inlineFormat(lines[i].replace(/^\s*[-*]\s+/, ""))}</li>`);
        i += 1;
      }
      html.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    if (!line.trim()) {
      i += 1;
      continue;
    }
    html.push(`<p>${inlineFormat(line)}</p>`);
    i += 1;
  }
  return html.join("");
}
