/**
 * Correspondence numbering service.
 *
 * Allocates human-readable numbers such as `IN-2026-000001` atomically using a
 * per-organization, per-`<prefix>-<year>` sequence document. Allocation uses a
 * raw `findOneAndUpdate` upsert so concurrent callers never receive the same
 * number.
 *
 * Manual numbers are assigned by the register action and never call this
 * service, so they do not consume a sequence.
 */
import { ObjectId } from "lesan";
import { coreApp } from "../mod.ts";
import { throwError } from "./throwError.ts";

export type CorrespondenceDirection = "incoming" | "outgoing" | "internal";

export type CorrespondenceNumber = {
  number: string;
  key: string;
  sequence: number;
  prefix: string;
  year: number;
};

export const directionPrefix: Record<CorrespondenceDirection, string> = {
  incoming: "IN",
  outgoing: "OUT",
  internal: "INT",
};

export const formatCorrespondenceNumber = (input: {
  prefix: string;
  year: number;
  sequence: number;
  padding?: number;
}): string =>
  `${input.prefix}-${input.year}-${
    String(input.sequence).padStart(input.padding ?? 6, "0")
  }`;

const DEFAULT_PADDING = 6;
const MAX_ALLOCATION_ATTEMPTS = 5;

type SequenceDocument = {
  current?: number;
  key?: string;
  prefix?: string;
  year?: number;
  padding?: number;
};

const isDuplicateKeyError = (error: unknown): boolean => {
  const code = (error as { code?: number } | null)?.code;
  if (code === 11000 || code === 11001) return true;

  const message = (error as { message?: string } | null)?.message ?? "";
  return message.includes("E11000") ||
    message.toLowerCase().includes("duplicate key");
};

export const nextCorrespondenceNumber = async (input: {
  organizationId: string;
  direction: CorrespondenceDirection;
  date?: Date;
}): Promise<CorrespondenceNumber> => {
  const prefix = directionPrefix[input.direction];
  const year = (input.date ?? new Date()).getFullYear();
  const key = `${prefix}-${year}`;
  const padding = DEFAULT_PADDING;
  const organizationId = new ObjectId(input.organizationId);
  const now = new Date();
  const collection = coreApp.odm.getCollection("correspondenceSequence");

  for (let attempt = 0; attempt < MAX_ALLOCATION_ATTEMPTS; attempt++) {
    try {
      const result = await collection.findOneAndUpdate(
        { "organization._id": organizationId, key },
        {
          $inc: { current: 1 },
          $setOnInsert: {
            prefix,
            year,
            padding,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true, returnDocument: "after" },
      );

      const document =
        ((result as { value?: SequenceDocument } | null)?.value ??
          result) as SequenceDocument | null;

      if (!document) {
        return throwError("Failed to allocate correspondence number");
      }

      const sequence = Number(document.current ?? 0);

      return {
        number: formatCorrespondenceNumber({
          prefix,
          year,
          sequence,
          padding,
        }),
        key,
        sequence,
        prefix,
        year,
      };
    } catch (error) {
      if (isDuplicateKeyError(error) && attempt < MAX_ALLOCATION_ATTEMPTS - 1) {
        continue;
      }
      throw error;
    }
  }

  return throwError("Failed to allocate correspondence number");
};
