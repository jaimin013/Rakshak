/**
 * Renders a search snippet with the matched terms marked.
 *
 * `ts_headline` wraps matches in `<<` and `>>` rather than HTML tags,
 * deliberately: the snippet is document text, and document text is hostile
 * input (invariant 8). Asking Postgres for HTML and rendering it would mean
 * injecting markup from an uploaded file straight into the page. The sentinels
 * are split on here and the surrounding text is rendered as text, so a document
 * containing a script tag displays that tag rather than running it.
 */
export function Snippet({ text }: { text: string }) {
  const parts = text.split(/(<<[^>]*?>>)/g);

  return (
    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
      {parts.map((part, index) =>
        part.startsWith('<<') && part.endsWith('>>') ? (
          <mark
            key={index}
            className="rounded bg-pending/15 px-0.5 text-foreground"
          >
            {part.slice(2, -2)}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </p>
  );
}
