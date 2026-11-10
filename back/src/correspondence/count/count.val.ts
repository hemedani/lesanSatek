import { coerce, date, enums, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";
import {
  correspondence_confidentiality_array,
  correspondence_direction_array,
  correspondence_priority_array,
  correspondence_status_array,
  correspondence_type_array,
} from "@model";

export const countValidator = () => {
  return object({
    set: object({
      ...activeRoleMixin,
      search: optional(string()),
      status: optional(enums(correspondence_status_array)),
      direction: optional(enums(correspondence_direction_array)),
      type: optional(enums(correspondence_type_array)),
      priority: optional(enums(correspondence_priority_array)),
      confidentiality: optional(enums(correspondence_confidentiality_array)),
      categoryId: optional(objectIdValidation),
      ownerUnitId: optional(objectIdValidation),
      assignedToId: optional(objectIdValidation),
      organizationId: optional(objectIdValidation),
      fromDate: optional(coerce(date(), string(), (value) => new Date(value))),
      toDate: optional(coerce(date(), string(), (value) => new Date(value))),
    }),
  });
};
