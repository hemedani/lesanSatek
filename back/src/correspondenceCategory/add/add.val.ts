import {
  array,
  enums,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";
import {
  correspondence_confidentiality_array,
  correspondence_priority_array,
} from "@model";
import { selectStruct } from "../../../mod.ts";

export const addValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      organizationId: objectIdValidation,
      name: string(),
      enName: optional(string()),
      description: optional(string()),
      keywords: optional(array(string())),
      defaultPriority: optional(enums(correspondence_priority_array)),
      defaultConfidentiality: optional(
        enums(correspondence_confidentiality_array),
      ),
      parentCategoryId: optional(objectIdValidation),
      defaultAssigneeUnitId: optional(objectIdValidation),
    }),
    get: selectStruct("correspondenceCategory", 2),
  });
