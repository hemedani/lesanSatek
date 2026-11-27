import { enums, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";

export const countValidator = () => {
  return object({
    set: object({
      ...activeRoleMixin,
      status: optional(string()),
      tenderId: optional(objectIdValidation),
      storeId: optional(objectIdValidation),
    }),
    get: object({ qty: optional(enums([0, 1])) }),
  });
};
