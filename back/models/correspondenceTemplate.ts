/**
 * CorrespondenceTemplate — Reusable subject/body template for correspondences.
 *
 * Templates declare typed variables that are substituted when a correspondence
 * is composed from the template.
 *
 * Pure fields: name, enName, description, subjectTemplate, bodyTemplate,
 *   direction, type, defaultPriority, defaultConfidentiality, variables,
 *   isActive, version
 * Relations: organization (Organization), createdBy (User),
 *   category (CorrespondenceCategory)
 */
import { coreApp } from "../mod.ts";
import {
  array,
  boolean,
  coerce,
  defaulted,
  number,
  object,
  optional,
  type RelationDataType,
  type RelationSortOrderType,
  string,
} from "lesan";
import { createUpdateAt } from "@lib";
import {
  correspondenceCategory_excludes,
  organization_excludes,
  user_excludes,
} from "./excludes.ts";
import {
  correspondence_confidentiality_array,
  correspondence_confidentiality_emums,
  correspondence_direction_array,
  correspondence_direction_emums,
  correspondence_priority_array,
  correspondence_priority_emums,
  correspondence_type_array,
  correspondence_type_emums,
  template_variable_type_array,
  template_variable_type_emums,
} from "./correspondenceConstants.ts";

export const correspondenceTemplate_pure = {
  name: string(),
  enName: optional(string()),
  description: optional(string()),
  subjectTemplate: string(),
  bodyTemplate: string(),
  direction: coerce(
    correspondence_direction_emums,
    string(),
    (value) => value as typeof correspondence_direction_array[number],
  ),
  type: defaulted(
    coerce(
      correspondence_type_emums,
      string(),
      (value) => value as typeof correspondence_type_array[number],
    ),
    "letter",
  ),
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
  variables: defaulted(
    array(object({
      key: string(),
      label: string(),
      type: coerce(
        template_variable_type_emums,
        string(),
        (value) => value as typeof template_variable_type_array[number],
      ),
      required: defaulted(boolean(), false),
      defaultValue: optional(string()),
      source: optional(string()),
    })),
    [],
  ),
  isActive: defaulted(boolean(), true),
  version: defaulted(number(), 1),
  ...createUpdateAt,
};

export const correspondenceTemplate_relations = {
  organization: {
    schemaName: "organization",
    type: "single" as RelationDataType,
    optional: false,
    excludes: organization_excludes,
    relatedRelations: {
      correspondenceTemplates: {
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
      createdCorrespondenceTemplates: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  category: {
    schemaName: "correspondenceCategory",
    type: "single" as RelationDataType,
    optional: true,
    excludes: correspondenceCategory_excludes,
    relatedRelations: {
      correspondenceTemplates: {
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

export const correspondenceTemplates = () =>
  coreApp.odm.newModel(
    "correspondenceTemplate",
    correspondenceTemplate_pure,
    correspondenceTemplate_relations,
  );
