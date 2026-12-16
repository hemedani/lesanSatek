/**
 * Stuff — Store inventory of a specific Ware.
 *
 * Represents a specific quantity of a Ware available at a Store. Pricing can be
 * absolute (hasAbsolutePrice) or percentage-based (pricePercentage applied to
 * Ware.price). Supports long-term payment pricing with per-month markups
 * (twoMonthPricePercent through twentyFourMonthPricePercent). Expiration tracking,
 * barcode/QR code, and API sync fields are included.
 * All 4 hierarchy levels are denormalized on Stuff for query efficiency.
 *
 * Pure fields: quantity, price, hasAbsolutePrice, pricePercentage, expiration,
 *   barcode, qrc, isBarcodeSet, isQrcSet, isExpirationNear, photoUrl, apiId, apiLink,
 *   availableLongPayment, twoMonthPricePercent … twentyFourMonthPricePercent,
 *   twoMonth … twentyFourMonth
 * Relations: ware (Ware), store (Store), wareType (WareType), wareClass (WareClass),
 *   wareGroup (WareGroup), wareModel (WareModel)
 *
 * @example
 * // TSH Kit available at a pharmacy store
 * {
 *   _id: ObjectId("..."),
 *   quantity: 50,
 *   price: 260000,
 *   hasAbsolutePrice: true,
 *   expiration: ISODate("2025-06-01"),
 *   barcode: 1234567890123,
 *   qrc: "QR-ABC123",
 *   isBarcodeSet: true,
 *   isQrcSet: true,
 *   isExpirationNear: false,
 *   availableLongPayment: "12 ماهه",
 *   sixMonthPricePercent: 10,
 *   twelveMonthPricePercent: 20,
 *   createdAt: ISODate("2024-03-01T10:00:00Z"),
 *   updatedAt: ISODate("2024-06-15T14:00:00Z")
 * }
 */
import { coreApp } from "../mod.ts";
import {
  boolean,
  coerce,
  date,
  defaulted,
  number,
  optional,
  string,
  type RelationDataType,
  type RelationSortOrderType,
} from "lesan";
import { createUpdateAt } from "@lib";
import {
  ware_excludes,
  store_excludes,
  wareType_excludes,
  wareClass_excludes,
  wareGroup_excludes,
  wareModel_excludes,
} from "./excludes.ts";

export const stuff_pure = {
  quantity: number(),
  price: number(),
  hasAbsolutePrice: defaulted(boolean(), false),
  pricePercentage: optional(number()),
  expiration: optional(coerce(date(), string(), (value) => new Date(value))),
  barcode: optional(number()),
  qrc: optional(string()),
  isBarcodeSet: defaulted(boolean(), false),
  isQrcSet: defaulted(boolean(), false),
  isExpirationNear: optional(boolean()),
  photoUrl: optional(string()),
  apiId: optional(string()),
  apiLink: optional(string()),
  availableLongPayment: optional(string()),
  twoMonthPricePercent: optional(number()),
  threeMonthPricePercent: optional(number()),
  fourMonthPricePercent: optional(number()),
  fiveMonthPricePercent: optional(number()),
  sixMonthPricePercent: optional(number()),
  sevenMonthPricePercent: optional(number()),
  eightMonthPricePercent: optional(number()),
  nineMonthPricePercent: optional(number()),
  tenMonthPricePercent: optional(number()),
  elevenMonthPricePercent: optional(number()),
  twelveMonthPricePercent: optional(number()),
  eighteenMonthPricePercent: optional(number()),
  twentyFourMonthPricePercent: optional(number()),
  twoMonth: optional(number()),
  threeMonth: optional(number()),
  fourMonth: optional(number()),
  fiveMonth: optional(number()),
  sixMonth: optional(number()),
  sevenMonth: optional(number()),
  eightMonth: optional(number()),
  nineMonth: optional(number()),
  tenMonth: optional(number()),
  elevenMonth: optional(number()),
  twelveMonth: optional(number()),
  eighteenMonth: optional(number()),
  twentyFourMonth: optional(number()),
  ...createUpdateAt,
};

export const stuff_relations = {
  ware: {
    schemaName: "ware",
    type: "single" as RelationDataType,
    optional: false,
    excludes: ware_excludes,
    relatedRelations: {
      stuffs: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: { field: "_id", order: "desc" as RelationSortOrderType },
      },
    },
  },
  store: {
    schemaName: "store",
    type: "single" as RelationDataType,
    optional: false,
    excludes: store_excludes,
    relatedRelations: {
      stuffs: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: { field: "_id", order: "desc" as RelationSortOrderType },
      },
    },
  },
  wareType: {
    schemaName: "wareType",
    type: "single" as RelationDataType,
    optional: false,
    excludes: wareType_excludes,
    relatedRelations: {
      stuffs: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: { field: "_id", order: "desc" as RelationSortOrderType },
      },
    },
  },
  wareClass: {
    schemaName: "wareClass",
    type: "single" as RelationDataType,
    optional: false,
    excludes: wareClass_excludes,
    relatedRelations: {
      stuffs: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: { field: "_id", order: "desc" as RelationSortOrderType },
      },
    },
  },
  wareGroup: {
    schemaName: "wareGroup",
    type: "single" as RelationDataType,
    optional: false,
    excludes: wareGroup_excludes,
    relatedRelations: {
      stuffs: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: { field: "_id", order: "desc" as RelationSortOrderType },
      },
    },
  },
  wareModel: {
    schemaName: "wareModel",
    type: "single" as RelationDataType,
    optional: false,
    excludes: wareModel_excludes,
    relatedRelations: {
      stuffs: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: { field: "_id", order: "desc" as RelationSortOrderType },
      },
    },
  },
};

export const stuffs = () =>
  coreApp.odm.newModel("stuff", stuff_pure, stuff_relations);

// `stuff` has no `name` field of its own — a Stuff is identified by the `ware`
// it embeds — so the old `{ name: "text" }` index covered nothing and every
// `$text` search in `stuff.gets` came back empty. The useful index spans the
// denormalised ware fields plus the two scannable codes. MongoDB allows only
// one text index per collection, so an existing `name_text` index must be
// dropped first or every boot fails with "An equivalent index already exists
// with a different name".
export const createStuffTextIndex = async () => {
  const collection = coreApp.odm.getCollection("stuff");
  try {
    const indexes = await collection.listIndexes().toArray();
    for (const index of indexes) {
      const weights = index.weights as Record<string, unknown> | undefined;
      if (
        index.name === "name_text" &&
        weights &&
        Object.keys(weights).length === 1 &&
        Object.keys(weights)[0] === "name"
      ) {
        await collection.dropIndex(index.name as string);
      }
    }
    await collection.createIndex(
      {
        "ware.name": "text",
        "ware.enName": "text",
        "ware.brand": "text",
        "ware.irc": "text",
        barcode: "text",
        qrc: "text",
      },
      { name: "stuff_text" },
    );
  } catch (error) {
    console.error(
      "Stuff text index migration/creation failed:",
      (error as Error).message,
    );
  }
};
