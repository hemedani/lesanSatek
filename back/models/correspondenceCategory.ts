/**
 * CorrespondenceCategory — Hierarchical classification for correspondences.
 *
 * Categories carry default priority/confidentiality and keywords used by the
 * rule engine and AI classifier.
 *
 * Pure fields: name, enName, description, keywords, defaultPriority,
 *   defaultConfidentiality, isActive
 * Relations: organization (Organization), createdBy (User),
 *   parentCategory (CorrespondenceCategory), defaultAssigneeUnit (Unit)
 */
import { coreApp } from "../mod.ts";
import {
  array,
  boolean,
  coerce,
  defaulted,
  optional,
  type RelationDataType,
  type RelationSortOrderType,
  string,
} from "lesan";
import { createUpdateAt } from "@lib";
import {
  correspondenceCategory_excludes,
  organization_excludes,
  unit_excludes,
  user_excludes,
} from "./excludes.ts";
import {
  correspondence_confidentiality_array,
  correspondence_confidentiality_emums,
  correspondence_priority_array,
  correspondence_priority_emums,
} from "./correspondenceConstants.ts";

export const correspondenceCategory_pure = {
  name: string(),
  enName: optional(string()),
  description: optional(string()),
  keywords: defaulted(array(string()), []),
  defaultPriority: defaulted(
    coerce(
      correspondence_priority_emums,
      string(),
      (value) => value as typeof correspondence_priority_array[number],
    ),
    "Normal",
  ),
  defaultConfidentiality: defaulted(
    coerce(
      correspondence_confidentiality_emums,
      string(),
      (value) => value as typeof correspondence_confidentiality_array[number],
    ),
    "Internal",
  ),
  isActive: defaulted(boolean(), true),
  ...createUpdateAt,
};

export const correspondenceCategory_relations = {
  organization: {
    schemaName: "organization",
    type: "single" as RelationDataType,
    optional: false,
    excludes: organization_excludes,
    relatedRelations: {
      correspondenceCategories: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  createdBy: {
    schemaName: "user",
    type: "single" as RelationDataType,
    optional: false,
    excludes: user_excludes,
    relatedRelations: {
      createdCorrespondenceCategories: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  parentCategory: {
    schemaName: "correspondenceCategory",
    type: "single" as RelationDataType,
    optional: true,
    excludes: correspondenceCategory_excludes,
    relatedRelations: {
      subCategories: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  defaultAssigneeUnit: {
    schemaName: "unit",
    type: "single" as RelationDataType,
    optional: true,
    excludes: unit_excludes,
    relatedRelations: {
      defaultCorrespondenceCategories: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
};

export const correspondenceCategories = () =>
  coreApp.odm.newModel(
    "correspondenceCategory",
    correspondenceCategory_pure,
    correspondenceCategory_relations,
  );
