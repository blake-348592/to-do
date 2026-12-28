// Measure tabs at Markdown's four-column stops. A list item's text column
// becomes the baseline for child items and indented code within that list.
function columns(prefix: string, column = 0) {
  for (const ch of prefix) column += ch === "\t" ? 4 - column % 4 : 1;
  return column;
}

class Indentation {
  private list: number[] = [];
  private quotes = 0;

  inspect(raw: string) {
    let content = raw;
    let quotes = 0;
    while (/^ {0,3}>/.test(content)) {
      content = content.replace(/^ {0,3}>[ \t]?/, "");
      quotes++;
    }
    const spaces = /^[ \t]*/.exec(content)![0];
    const indent = columns(spaces);
    const body = content.slice(spaces.length);
    if (!body) return { body, nested: false, code: false };
    if (this.quotes !== quotes) this.list.length = 0;
    this.quotes = quotes;
    while (this.list.length && indent < this.list[this.list.length - 1]!) this.list.pop();
    const base = this.list[this.list.length - 1] ?? 0;
    if (indent >= base + 4) return { code: true, body, nested: false };
    const marker = /^([-*+]|\d{1,9}[.)])([ \t]+)/.exec(body);
    if (marker) {
      const end = indent + marker[1]!.length;
      const column = columns(marker[2]!, end);
      this.list.push(column > end + 4 ? end + 1 : column);
    }
    return { code: false, body: marker ? body.slice(marker[0].length) : body, nested: quotes > 0 || this.list.length > 0 };
  }
}

// Metadata can lag the live editor. Always apply the same block checks, even
// when Obsidian has also supplied a set of eligible task line numbers.
export function* markdownLines(text: string, strict = false) {
  let offset = 0;
  let line = -1;
  let frontmatter = false;
  let fence = "";
  let comment = "";
  let planner = false;
  const indent = new Indentation();
  for (const piece of text.split("\n")) {
    const raw = piece.replace(/\r$/, "");
    const from = offset;
    offset += piece.length + 1;
    line++;
    if (line === 0 && raw.replace(/^\uFEFF/, "").trimEnd() === "---") { frontmatter = true; continue; }
    if (frontmatter) {
      if (/^(?:---|\.\.\.)\s*$/.test(raw)) frontmatter = false;
      continue;
    }
    if (fence) {
      const stripped = raw.replace(/^(?:[ \t]*>[ \t]?)*[ \t]*/, "");
      if (stripped.startsWith(fence) && /^(?:\x60+|~+)\s*$/.test(stripped)) fence = "";
      continue;
    }
    if (comment) {
      if (raw.includes(comment)) comment = "";
      continue;
    }
    if (planner) {
      if (raw.trim() === "%% to-do:end %%") planner = false;
      continue;
    }
    const block = indent.inspect(raw);
    if (block.code) continue;
    const code = /^(\x60{3,}|~{3,})/.exec(block.body);
    if (code?.[1]) { fence = code[1]; continue; }
    if (raw.trim() === "%% to-do:begin %%") { planner = true; continue; }
    if (raw.lastIndexOf("<%") > raw.lastIndexOf("%>")) comment = "%>";
    else if (raw.lastIndexOf("<!--") > raw.lastIndexOf("-->")) comment = "-->";
    else if ((raw.split("%%").length - 1) % 2) comment = "%%";
    if (!comment && !raw.includes("<%")) yield { raw, from, line, nested: block.nested };
  }
  if (strict && (frontmatter || fence || comment || planner)) {
    throw new Error("Close unfinished frontmatter, code blocks or comments before adding a task.");
  }
}

export function* headings(text: string) {
  let previous: { line: number; raw: string; from: number } | undefined;
  for (const item of markdownLines(text, true)) {
    const { raw, from, line, nested } = item;
    const heading = /^ {0,3}#{1,6}(?:[ \t]+(.*))?$/.exec(raw);
    if (!nested && heading) {
      yield { from, name: (heading[1] ?? "").trim().replace(/\s+#+$/, "") };
    } else if (!nested && previous && previous.line === line - 1 && /^ {0,3}(?:=+|-+)\s*$/.test(raw)) {
      yield { from: previous.from, name: previous.raw.trim() };
    }
    previous = !nested && !heading && raw.trim() ? item : undefined;
  }
}
