import { array, coerce, date, enums, object, optional, string } from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import {
  correspondence_direction_array,
  correspondence_priority_array,
  correspondence_status_array,
  correspondence_type_array,
} from "@model";
import { selectStruct } from "../../../mod.ts";

export const getOutboxValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      status: optional(array(enums(correspondence_status_array))),
      direction: optional(enums(correspondence_direction_array)),
      type: optional(enums(correspondence_type_array)),
      priority: optional(enums(correspondence_priority_array)),
      fromDate: optional(coerce(date(), string(), (value) => new Date(value))),
      toDate: optional(coerce(date(), string(), (value) => new Date(value))),
    }),
    get: selectStruct("correspondence", 2),
  });
