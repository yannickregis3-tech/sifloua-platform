import type { ReactNode } from "react";

// Rendu sûr d’un texte simple : ## titre, - liste, 1. étapes, **gras**. Aucun HTML n’est interprété.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={index}>{part.slice(2, -2)}</strong> : part,
  );
}

function blocks(lines: string[]): ReactNode[] {
  const output: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }
    const marker = /^- /.test(line) ? /^- / : /^\d+\. /.test(line) ? /^\d+\. / : null;
    if (marker) {
      const ordered = /^\d/.test(line);
      const start = index;
      const items: ReactNode[] = [];
      while (index < lines.length && marker.test(lines[index].trim())) {
        items.push(<li key={index}>{inline(lines[index].trim().replace(marker, ""))}</li>);
        index += 1;
      }
      output.push(ordered ? <ol key={start}>{items}</ol> : <ul key={start}>{items}</ul>);
      continue;
    }
    if (line.startsWith("### ")) output.push(<h3 key={index}>{inline(line.slice(4))}</h3>);
    else output.push(<p key={index}>{inline(line)}</p>);
    index += 1;
  }
  return output;
}

export function LessonContent({ body }: { body: string }) {
  const sections: { title: string | null; lines: string[] }[] = [{ title: null, lines: [] }];
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith("## ")) sections.push({ title: line.slice(3).trim(), lines: [] });
    else if (!line.startsWith("# ")) sections[sections.length - 1].lines.push(line);
  }
  return (
    <div className="lesson-content">
      {sections.filter((section) => section.title || section.lines.some((line) => line.trim())).map((section, index) => {
        const title = section.title ?? "";
        const tone = /^à retenir/i.test(title) ? "key" : /^(attention|le piège)/i.test(title) ? "warn" : /^exemple/i.test(title) ? "example" : "";
        return (
          <section key={index} className={tone ? `block ${tone}` : "block"}>
            {section.title && <h2>{inline(section.title)}</h2>}
            {blocks(section.lines)}
          </section>
        );
      })}
    </div>
  );
}
