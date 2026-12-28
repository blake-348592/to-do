// Walk visible lines with offsets into the original string, including CRLF.
export function* markdownLines(text: string, strict = false) {
  let offset = 0;
  let line = -1;
  let frontmatter = false;
  let fence = "";
  let comment = "";
  let planner = false;
  for (const piece of text.split("\n")) {
    const raw = piece.replace(/\r$/, "");
    const from = offset;
    offset += piece.length + 1;
    line++;
    const stripped = raw.replace(/^(?:[ \t]*>[ \t]?)*[ \t]*/, "");
    if (line === 0 && raw.replace(/^\uFEFF/, "").trimEnd() === "---") { frontmatter = true; continue; }
    if (frontmatter) {
      if (/^(?:---|\.\.\.)\s*$/.test(raw)) frontmatter = false;
      continue;
    }
    if (fence) {
      if (stripped.startsWith(fence) && /^(?:\x60+|~+)\s*$/.test(stripped)) fence = "";
      continue;
    }
    if (comment) {
      if (raw.includes(comment)) comment = "";
      continue;
    }
    if (raw.trim() === "%% to-do:begin %%") { planner = true; continue; }
    if (raw.trim() === "%% to-do:end %%") { planner = false; continue; }
    if (planner) continue;
    const code = /^(\x60{3,}|~{3,})/.exec(stripped);
    if (code?.[1]) { fence = code[1]; continue; }
    if (raw.lastIndexOf("<!--") > raw.lastIndexOf("-->")) comment = "-->";
    else if ((raw.split("%%").length - 1) % 2) comment = "%%";
    if (!comment) yield { raw, from, line };
  }
  if (strict && (frontmatter || fence || comment || planner)) {
    throw new Error("Close unfinished frontmatter, code blocks or comments before adding a task.");
  }
}
