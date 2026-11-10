import { array, enums, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { signature_role_array, signature_status_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const getsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      correspondenceId: optional(objectIdValidation),
      status: optional(array(enums(signature_status_array))),
      role: optional(enums(signature_role_array)),
    }),
    get: selectStruct("correspondenceSignature", 2),
  });
