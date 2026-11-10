import { array, coerce, date, enums, object, optional, string } from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { routing_action_array, routing_status_array } from "@model";

export const getMyTasksValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      status: optional(array(enums(routing_status_array))),
      action: optional(enums(routing_action_array)),
      dueBefore: optional(coerce(date(), string(), (value) => new Date(value))),
    }),
  });
