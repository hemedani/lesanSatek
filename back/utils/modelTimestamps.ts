/**
 * Stamps `createdAt` / `updatedAt` on every document written through a model.
 *
 * Why this exists
 * ---------------
 * Models declare their timestamps through `createUpdateAt`
 * (`optional(defaulted(date(), () => new Date()))`). Those defaults are applied
 * by superstruct's `create()` — but only for fields that are actually present
 * in the *act's* validator. Most `add` acts hand-write their `set` schema
 * instead of spreading `<model>_pure`, so the fields never reach the validator,
 * the default never fires, and the document is inserted without a timestamp.
 *
 * The consequences are user-visible: every admin list sorts by `createdAt`, so
 * "جدیدترین" silently degraded to insertion order, and date columns rendered
 * «—» for records created through the API (the seed script wrote timestamps by
 * hand, which is why the gap was easy to miss).
 *
 * Stamping at the model boundary fixes the whole class in one place, including
 * models whose `add` act does not exist yet. The guard keeps any value an act
 * already set, so explicit timestamps (e.g. the correspondence → request
 * bridge) are preserved.
 */

type InsertArgs = {
  doc?: Record<string, unknown>;
  docs?: Record<string, unknown>[];
  [key: string]: unknown;
};

type StampableModel = {
  insertOne?: (args: InsertArgs) => unknown;
  insertMany?: (args: InsertArgs) => unknown;
  findOneAndUpdate?: (args: Record<string, unknown>) => unknown;
};

const stamp = (doc: Record<string, unknown>, now: Date) => {
  const next = { ...doc };

  if (next.createdAt === undefined || next.createdAt === null) {
    next.createdAt = now;
  }
  if (next.updatedAt === undefined || next.updatedAt === null) {
    next.updatedAt = now;
  }

  return next;
};

/**
 * Adds `createdAt` / `updatedAt` to inserted documents and refreshes
 * `updatedAt` on `$set`-style updates. Mutates the model in place and returns
 * it so it can be used inline: `const user = withTimestamps(users())`.
 */
export const withTimestamps = <T>(model: T): T => {
  const target = model as StampableModel;
  const { insertOne, insertMany, findOneAndUpdate } = target;

  if (insertOne) {
    target.insertOne = (args: InsertArgs) => {
      const now = new Date();

      return insertOne({
        ...args,
        doc: stamp((args.doc ?? {}) as Record<string, unknown>, now),
      });
    };
  }

  if (insertMany) {
    target.insertMany = (args: InsertArgs) => {
      const now = new Date();

      return insertMany({
        ...args,
        docs: (args.docs ?? []).map((doc) => stamp(doc, now)),
      });
    };
  }

  if (findOneAndUpdate) {
    target.findOneAndUpdate = (args: Record<string, unknown>) => {
      const update = args.update;

      // Only plain `$`-operator updates get a timestamp; aggregation pipelines
      // and replacement documents are left untouched.
      if (
        update &&
        typeof update === "object" &&
        !Array.isArray(update) &&
        Object.keys(update as Record<string, unknown>).every((key) =>
          key.startsWith("$")
        )
      ) {
        const operatorUpdate = update as Record<string, Record<string, unknown>>;
        const set = operatorUpdate.$set ?? {};

        if (set.updatedAt === undefined) {
          return findOneAndUpdate({
            ...args,
            update: { ...operatorUpdate, $set: { ...set, updatedAt: new Date() } },
          });
        }
      }

      return findOneAndUpdate(args);
    };
  }

  return model;
};
