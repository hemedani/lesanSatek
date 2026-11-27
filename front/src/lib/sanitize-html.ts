const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
  "blockquote",
  "a",
  "span",
  "div",
]);

const VOID_TAGS = new Set(["br"]);

const ALIGN_TAGS = new Set(["p", "div", "span", "h2", "h3", "blockquote", "li"]);

const DANGEROUS_ELEMENT =
  /<(script|style|iframe|object|embed|noscript|template|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

const DANGEROUS_SELF_CLOSING =
  /<(script|style|iframe|object|embed|noscript|template|svg|math)\b[^>]*\/?>/gi;

const COMMENT = /<!--[\s\S]*?-->/g;

const TOKEN = /<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>/g;

const ATTR =
  /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function escapeText(value: string): string {
  return value
    .replace(/&(?!(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function sanitizeTag(raw: string): string {
  const isClosing = /^<\s*\//.test(raw);
  const nameMatch = raw.match(/^<\s*\/?\s*([a-zA-Z][a-zA-Z0-9]*)/);
  if (!nameMatch) return "";

  const tag = nameMatch[1].toLowerCase();
  if (!ALLOWED_TAGS.has(tag)) return "";
  if (isClosing) return `</${tag}>`;

  const inner = raw.slice(nameMatch[0].length, raw.lastIndexOf(">"));
  const attributes: string[] = [];

  ATTR.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR.exec(inner))) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";

    if (name === "href" && tag === "a") {
      const href = value.trim();
      if (/^(https?:|mailto:)/i.test(href)) {
        attributes.push(`href="${escapeAttribute(href)}"`);
      }
    }

    if (name === "style") {
      const safeStyles: string[] = [];

      if (ALIGN_TAGS.has(tag)) {
        const align = value.match(/text-align\s*:\s*(start|center|end|justify|right|left)/i);
        if (align) {
          const rawAlign = align[1].toLowerCase();
          const logical = rawAlign === "right" ? "end" : rawAlign === "left" ? "start" : rawAlign;
          safeStyles.push(`text-align: ${logical}`);
        }
      }

      if (/font-weight\s*:\s*(bold|bolder|[6-9]00)/i.test(value)) {
        safeStyles.push("font-weight: bold");
      }

      if (/font-style\s*:\s*italic/i.test(value)) {
        safeStyles.push("font-style: italic");
      }

      if (/text-decoration(?:-line)?\s*:[^;]*underline/i.test(value)) {
        safeStyles.push("text-decoration: underline");
      }

      if (/text-decoration(?:-line)?\s*:[^;]*line-through/i.test(value)) {
        safeStyles.push("text-decoration: line-through");
      }

      if (safeStyles.length > 0) {
        attributes.push(`style="${escapeAttribute(safeStyles.join("; "))}"`);
      }
    }
  }

  if (tag === "a") {
    attributes.push('rel="noopener noreferrer"', 'target="_blank"');
  }

  const suffix = attributes.length > 0 ? ` ${attributes.join(" ")}` : "";
  if (VOID_TAGS.has(tag)) return `<${tag}${suffix} />`;
  return `<${tag}${suffix}>`;
}

export function sanitizeHtml(input?: string | null): string {
  if (!input) return "";

  const cleaned = input
    .replace(COMMENT, "")
    .replace(DANGEROUS_ELEMENT, "")
    .replace(DANGEROUS_SELF_CLOSING, "");

  let output = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  TOKEN.lastIndex = 0;
  while ((match = TOKEN.exec(cleaned))) {
    output += escapeText(cleaned.slice(lastIndex, match.index));
    output += sanitizeTag(match[0]);
    lastIndex = match.index + match[0].length;
  }
  output += escapeText(cleaned.slice(lastIndex));

  return output;
}

export function sanitizedText(input?: string | null): string {
  if (!input) return "";
  return sanitizeHtml(input)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}
