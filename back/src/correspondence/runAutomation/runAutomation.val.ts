import {
  coerce,
  date,
  number,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";

export const runAutomationValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      organizationId: objectIdValidation,
      dueSoonDays: optional(number()),
      now: optional(coerce(date(), string(), (value) => new Date(value))),
    }),
  });
