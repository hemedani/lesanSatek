import {
  array,
  boolean,
  enums,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";
import {
  correspondence_confidentiality_array,
  correspondence_direction_array,
  correspondence_priority_array,
  correspondence_type_array,
  template_variable_type_array,
} from "@model";
import { selectStruct } from "../../../mod.ts";

export const updateValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      name: optional(string()),
      enName: optional(string()),
      description: optional(string()),
      subjectTemplate: optional(string()),
      bodyTemplate: optional(string()),
      direction: optional(enums(correspondence_direction_array)),
      type: optional(enums(correspondence_type_array)),
      defaultPriority: optional(enums(correspondence_priority_array)),
      defaultConfidentiality: optional(
        enums(correspondence_confidentiality_array),
      ),
      variables: optional(
        array(object({
          key: string(),
          label: string(),
          type: optional(enums(template_variable_type_array)),
          required: optional(boolean()),
          defaultValue: optional(string()),
          source: optional(string()),
        })),
      ),
      isActive: optional(boolean()),
    }),
    get: selectStruct("correspondenceTemplate", 2),
  });
