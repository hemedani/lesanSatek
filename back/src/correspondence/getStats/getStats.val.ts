import {
  coerce,
  date,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";

export const getStatsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      organizationId: objectIdValidation,
      fromDate: optional(coerce(date(), string(), (value) => new Date(value))),
      toDate: optional(coerce(date(), string(), (value) => new Date(value))),
    }),
  });
