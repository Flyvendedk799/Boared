/** Keep a deep match visible even when the source is several paragraphs long. */
export function TaskMatch({ text, term }: { text: string; term: string }) {
  const index = text.toLowerCase().indexOf(term);
  if (index < 0 || !term) return null;
  const start = Math.max(0, index - 32);
  const end = index + term.length;
  return (
    <span className="block break-words text-xs font-normal leading-relaxed text-muted-foreground">
      {start > 0 && "…"}
      {text.slice(start, index)}
      <mark className="rounded-sm bg-warning/25 text-foreground">{text.slice(index, end)}</mark>
      {text.slice(end, end + 64)}
      {text.length > end + 64 && "…"}
    </span>
  );
}
