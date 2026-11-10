import {
  enums,
  number,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";
import { signature_role_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const addValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      correspondenceId: objectIdValidation,
      userId: objectIdValidation,
      role: optional(enums(signature_role_array)),
      order: optional(number()),
      unitId: optional(objectIdValidation),
      comment: optional(string()),
    }),
    get: selectStruct("correspondenceSignature", 2),
  });
