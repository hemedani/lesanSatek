import { coerce, date, enums, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import {
  correspondence_confidentiality_array,
  correspondence_direction_array,
  correspondence_priority_array,
  correspondence_status_array,
  correspondence_type_array,
} from "@model";
import { selectStruct } from "../../../mod.ts";

export const getsValidator = () => {
  return object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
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
      sortBy: optional(
        enums([
          "createdAt",
          "updatedAt",
          "registeredAt",
          "dueDate",
          "subject",
          "number",
          "_id",
        ]),
      ),
      sortOrder: optional(enums(["asc", "desc"])),
    }),
    get: selectStruct("correspondence", 2),
  });
};
