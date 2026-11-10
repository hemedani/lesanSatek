import {
  correspondence_confidentiality_array,
  correspondence_priority_array,
  correspondence_type_array,
} from "../models/correspondenceConstants.ts";

export type CorrespondenceType =
  | "letter"
  | "memorandum"
  | "directive"
  | "circular"
  | "report"
  | "request"
  | "complaint"
  | "notification"
  | "other";

export type CorrespondencePriority = "Low" | "Normal" | "High" | "Urgent";

export type CorrespondenceConfidentiality =
  | "Public"
  | "Internal"
  | "Confidential"
  | "Secret";

export type ClassificationResult = {
  categoryId?: string;
  type?: CorrespondenceType;
  priority?: CorrespondencePriority;
  confidentiality?: CorrespondenceConfidentiality;
  confidence: number;
  keywords: string[];
  entities: { type: string; value: string }[];
  summary?: string;
};

export type RoutingSuggestion = {
  unitId: string;
  userId?: string;
  score: number;
  reason: string;
};

export type CorrespondenceCategoryInput = {
  _id: string;
  name: string;
  keywords: string[];
};

export type ClassifyInput = {
  subject: string;
  content?: string;
  summary?: string;
  categories: CorrespondenceCategoryInput[];
  confidentiality?: string;
};

export type SummarizeInput = {
  subject: string;
  content?: string;
  confidentiality?: string;
};

export type SuggestRoutingInput = {
  correspondence: Record<string, unknown>;
  units: Record<string, unknown>[];
};

export type DraftReplyInput = {
  correspondence: Record<string, unknown>;
  instruction?: string;
};

export interface CorrespondenceAIProvider {
  classify(input: ClassifyInput): Promise<ClassificationResult>;
  summarize(input: SummarizeInput): Promise<string>;
  suggestRouting(input: SuggestRoutingInput): Promise<RoutingSuggestion[]>;
  draftReply(
    input: DraftReplyInput,
  ): Promise<{ subject: string; body: string }>;
}

const KEYWORD_TABLES = [
  {
    key: "urgent",
    terms: ["فوری", "اضطراری", "urgent", "asap"],
  },
  {
    key: "confidential",
    terms: ["محرمانه", "confidential", "secret"],
  },
  {
    key: "request",
    terms: ["درخواست", "request", "please"],
  },
  {
    key: "circular",
    terms: ["بخشنامه", "circular"],
  },
  {
    key: "report",
    terms: ["گزارش", "report"],
  },
  {
    key: "complaint",
    terms: ["شکایت", "complaint"],
  },
] as const;

const TYPE_PRECEDENCE = [
  "complaint",
  "request",
  "report",
  "circular",
] as const;

const normalizeWhitespace = (value: string): string =>
  value.replace(/\s+/g, " ").trim();

const dedupe = (values: string[]): string[] => [...new Set(values)];

const matchedKeywordTables = (text: string): Map<string, string[]> => {
  const haystack = text.toLowerCase();
  const matches = new Map<string, string[]>();

  for (const table of KEYWORD_TABLES) {
    const terms = table.terms.filter((term) => haystack.includes(term));
    if (terms.length > 0) matches.set(table.key, [...terms]);
  }

  return matches;
};

const detectType = (matches: Map<string, string[]>): CorrespondenceType => {
  for (const key of TYPE_PRECEDENCE) {
    if (matches.has(key)) return key;
  }

  return "letter";
};

const detectPriority = (
  matches: Map<string, string[]>,
): CorrespondencePriority => matches.has("urgent") ? "Urgent" : "Normal";

const detectConfidentiality = (
  matches: Map<string, string[]>,
): CorrespondenceConfidentiality =>
  matches.has("confidential") ? "Confidential" : "Internal";

const categoryMatch = (
  categories: CorrespondenceCategoryInput[],
  text: string,
): { categoryId: string; keywords: string[] } | undefined => {
  const haystack = text.toLowerCase();
  let winner:
    | { categoryId: string; name: string; keywords: string[]; score: number }
    | undefined;

  for (const category of categories) {
    const matched = dedupe(
      (category.keywords ?? [])
        .filter((keyword): keyword is string => typeof keyword === "string")
        .map((keyword) => keyword.trim())
        .filter((keyword) => keyword.length > 0)
        .filter((keyword) => haystack.includes(keyword.toLowerCase()))
        .map((keyword) => keyword.toLowerCase()),
    );

    if (matched.length === 0) continue;

    const candidate = {
      categoryId: category._id,
      name: category.name ?? "",
      keywords: matched,
      score: matched.length,
    };

    if (
      !winner ||
      candidate.score > winner.score ||
      (candidate.score === winner.score && candidate.name < winner.name) ||
      (candidate.score === winner.score && candidate.name === winner.name &&
        candidate.categoryId < winner.categoryId)
    ) {
      winner = candidate;
    }
  }

  if (!winner) return undefined;

  return { categoryId: winner.categoryId, keywords: winner.keywords };
};

const collectEntityMatches = (
  regex: RegExp,
  text: string,
  type: string,
  valueOf: (match: RegExpExecArray) => string = (match) => match[0],
): { type: string; value: string }[] => {
  const entities: { type: string; value: string }[] = [];
  const pattern = new RegExp(
    regex.source,
    regex.flags.includes("g") ? regex.flags : `${regex.flags}g`,
  );

  for (const match of text.matchAll(pattern)) {
    const value = normalizeWhitespace(valueOf(match));
    if (value) entities.push({ type, value });
  }

  return entities;
};

const extractEntities = (
  text: string,
): { type: string; value: string }[] => {
  const raw = [
    ...collectEntityMatches(
      /\d[\d,.]*\s*(?:ریال|تومان|rial|toman)/gi,
      text,
      "amount",
    ),
    ...collectEntityMatches(/[$€£¥]\s*\d[\d,.]*/g, text, "amount"),
    ...collectEntityMatches(/\d[\d,.]*\s*[$€£¥]/g, text, "amount"),
    ...collectEntityMatches(/\b\d{4}-\d{2}-\d{2}\b/g, text, "date"),
    ...collectEntityMatches(
      /(?:شماره|registry|ref|reference)\s*[:#]?\s*([A-Za-z0-9-]+)/gi,
      text,
      "reference",
      (match) => match[1] ?? "",
    ),
  ];

  const seen = new Set<string>();
  const entities: { type: string; value: string }[] = [];

  for (const entity of raw) {
    const key = `${entity.type}:${entity.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entities.push(entity);
  }

  return entities;
};

const firstSentence = (content: string): string => {
  const normalized = normalizeWhitespace(content);
  if (!normalized) return "";

  const delimiters = [".", "!", "?", "؟", "。"];
  let boundary = -1;

  for (const delimiter of delimiters) {
    const index = normalized.indexOf(delimiter);
    if (index !== -1 && (boundary === -1 || index < boundary)) boundary = index;
  }

  let sentence = boundary === -1
    ? normalized
    : normalized.slice(0, boundary).trim();
  let truncated = boundary !== -1 &&
    normalized.slice(boundary + 1).trim().length > 0;

  if (sentence.length > 200) {
    sentence = sentence.slice(0, 200).trimEnd();
    truncated = true;
  }

  return truncated ? `${sentence}…` : sentence;
};

const validEnumValue = <T extends readonly string[]>(
  values: T,
  value: unknown,
): T[number] | undefined => {
  if (typeof value !== "string") return undefined;

  return (values as readonly string[]).includes(value)
    ? value as T[number]
    : undefined;
};

const normalizeClassification = (
  value: unknown,
): ClassificationResult => {
  const record = (value && typeof value === "object")
    ? value as Record<string, unknown>
    : {};
  const keywords = Array.isArray(record.keywords)
    ? record.keywords.filter((keyword): keyword is string =>
      typeof keyword === "string"
    )
    : [];
  const entities = Array.isArray(record.entities)
    ? record.entities
      .filter((entity): entity is Record<string, unknown> =>
        Boolean(entity) && typeof entity === "object"
      )
      .map((entity) => ({
        type: String(entity.type ?? ""),
        value: String(entity.value ?? ""),
      }))
      .filter((entity) => entity.type && entity.value)
    : [];
  const type = validEnumValue(correspondence_type_array, record.type);
  const priority = validEnumValue(
    correspondence_priority_array,
    record.priority,
  );
  const confidentiality = validEnumValue(
    correspondence_confidentiality_array,
    record.confidentiality,
  );

  return {
    ...(typeof record.categoryId === "string"
      ? { categoryId: record.categoryId }
      : {}),
    ...(type ? { type } : {}),
    ...(priority ? { priority } : {}),
    ...(confidentiality ? { confidentiality } : {}),
    confidence: typeof record.confidence === "number" &&
        Number.isFinite(record.confidence)
      ? Math.min(1, Math.max(0, record.confidence))
      : 0.3,
    keywords,
    entities,
    ...(typeof record.summary === "string" ? { summary: record.summary } : {}),
  };
};

const assertNotSecret = (correspondence: Record<string, unknown>): void => {
  if (String(correspondence.confidentiality ?? "") === "Secret") {
    throw new Error(
      "Remote correspondence AI refuses to process Secret content",
    );
  }
};

export class RuleBasedCorrespondenceAIProvider
  implements CorrespondenceAIProvider {
  async classify(input: ClassifyInput): Promise<ClassificationResult> {
    const text = [input.subject, input.content, input.summary]
      .filter((part): part is string => typeof part === "string" && part !== "")
      .join("\n");
    const matches = matchedKeywordTables(text);
    const category = categoryMatch(input.categories ?? [], text);
    const tableKeywords = [...matches.values()].flat();
    const keywords = dedupe([
      ...(tableKeywords.map((keyword) => keyword.toLowerCase())),
      ...(category?.keywords ?? []),
    ]);
    const summary = input.summary?.trim() ||
      (input.content?.trim()
        ? await this.summarize({
          subject: input.subject,
          content: input.content,
        })
        : undefined);

    return {
      ...(category ? { categoryId: category.categoryId } : {}),
      type: detectType(matches),
      priority: detectPriority(matches),
      confidentiality: detectConfidentiality(matches),
      confidence: Math.round(
        Math.min(1, 0.3 + 0.15 * (matches.size + (category ? 1 : 0))) * 100,
      ) / 100,
      keywords,
      entities: extractEntities(text),
      ...(summary ? { summary } : {}),
    };
  }

  summarize(input: SummarizeInput): Promise<string> {
    return Promise.resolve(
      input.content?.trim() ? firstSentence(input.content) : input.subject,
    );
  }

  suggestRouting(_input: SuggestRoutingInput): Promise<RoutingSuggestion[]> {
    return Promise.resolve([]);
  }

  draftReply(
    input: DraftReplyInput,
  ): Promise<{ subject: string; body: string }> {
    const subject = String(input.correspondence.subject ?? "").trim();
    const instruction = input.instruction?.trim();

    return Promise.resolve({
      subject: `Re: ${subject}`,
      body: instruction && instruction.length > 0
        ? instruction
        : `پاسخ به نامه: ${subject}`,
    });
  }
}

export class RemoteCorrespondenceAIProvider
  implements CorrespondenceAIProvider {
  private async post(payload: Record<string, unknown>): Promise<unknown> {
    const url = Deno.env.get("CORRESPONDENCE_AI_URL");
    const apiKey = Deno.env.get("CORRESPONDENCE_AI_API_KEY");
    const model = Deno.env.get("CORRESPONDENCE_AI_MODEL");

    if (!url) {
      throw new Error("CORRESPONDENCE_AI_URL is not configured");
    }

    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;

    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, ...payload }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(
        `Correspondence AI request failed with status ${response.status}`,
      );
    }

    return await response.json();
  }

  async classify(input: ClassifyInput): Promise<ClassificationResult> {
    assertNotSecret({ confidentiality: input.confidentiality });

    const response = await this.post({ task: "classify", input }) as {
      result?: unknown;
    } & Record<string, unknown>;

    return normalizeClassification(
      response && typeof response === "object" && "result" in response
        ? response.result
        : response,
    );
  }

  async summarize(input: SummarizeInput): Promise<string> {
    assertNotSecret({ confidentiality: input.confidentiality });

    const response = await this.post({ task: "summarize", input }) as {
      result?: unknown;
      summary?: unknown;
    } & Record<string, unknown>;

    if (typeof response?.summary === "string") return response.summary;
    if (typeof response?.result === "string") return response.result;

    return String(response?.result ?? "");
  }

  async suggestRouting(
    input: SuggestRoutingInput,
  ): Promise<RoutingSuggestion[]> {
    assertNotSecret(input.correspondence);

    const response = await this.post({ task: "suggestRouting", input }) as {
      suggestions?: unknown;
      result?: unknown;
    } & Record<string, unknown>;
    const raw = Array.isArray(response?.suggestions)
      ? response.suggestions
      : Array.isArray(response?.result)
      ? response.result
      : [];

    return raw
      .filter((item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object"
      )
      .map((item) => ({
        unitId: String(item.unitId ?? ""),
        ...(typeof item.userId === "string" && item.userId
          ? { userId: item.userId }
          : {}),
        score: typeof item.score === "number" && Number.isFinite(item.score)
          ? item.score
          : 0,
        reason: String(item.reason ?? ""),
      }))
      .filter((suggestion) => suggestion.unitId);
  }

  async draftReply(
    input: DraftReplyInput,
  ): Promise<{ subject: string; body: string }> {
    assertNotSecret(input.correspondence);

    const response = await this.post({ task: "draftReply", input }) as {
      result?: unknown;
      subject?: unknown;
      body?: unknown;
    } & Record<string, unknown>;
    const result = (response?.result && typeof response.result === "object")
      ? response.result as Record<string, unknown>
      : response;

    return {
      subject: String(result?.subject ?? ""),
      body: String(result?.body ?? ""),
    };
  }
}

const defaultRuleProvider = new RuleBasedCorrespondenceAIProvider();
let testProvider: CorrespondenceAIProvider | null = null;

export const setCorrespondenceAIProviderForTest = (
  provider: CorrespondenceAIProvider | null,
): void => {
  testProvider = provider;
};

export const getCorrespondenceAIProvider = (): CorrespondenceAIProvider => {
  if (testProvider) return testProvider;

  if (
    (Deno.env.get("CORRESPONDENCE_AI_PROVIDER") ?? "").trim().toLowerCase() ===
      "remote"
  ) {
    return new RemoteCorrespondenceAIProvider();
  }

  return defaultRuleProvider;
};

export const safeClassify = async (
  input: ClassifyInput,
): Promise<ClassificationResult> => {
  try {
    return await getCorrespondenceAIProvider().classify(input);
  } catch {
    return await defaultRuleProvider.classify(input);
  }
};

export const safeSummarize = async (
  input: SummarizeInput,
): Promise<string> => {
  try {
    return await getCorrespondenceAIProvider().summarize(input);
  } catch {
    return await defaultRuleProvider.summarize(input);
  }
};
