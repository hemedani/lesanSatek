import {
  coerce,
  date,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const registerValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      number: optional(string()),
      date: optional(coerce(date(), string(), (value) => new Date(value))),
    }),
    get: selectStruct("correspondence", 2),
  });
