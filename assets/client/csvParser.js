function countUnquoted(text, delimiter) {
  let count = 0, quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') { i += 1; continue; }
    if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) count += 1;
    else if ((char === "\r" || char === "\n") && !quoted) break;
  }
  return count;
}

export function parseCsv(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const delimiter = countUnquoted(source, ";") > countUnquoted(source, ",") ? ";" : ",";
  const rows = [], row = [];
  let cell = "", quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(cell); cell = "";
    } else if ((char === "\r" || char === "\n") && !quoted) {
      row.push(cell); rows.push(row.splice(0)); cell = "";
      if (char === "\r" && source[i + 1] === "\n") i += 1;
    } else cell += char;
  }
  if (cell.length || row.length || !rows.length) { row.push(cell); rows.push(row); }
  return rows.filter((cells) => cells.some((value) => String(value).trim() !== ""));
}
