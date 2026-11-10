import { object, objectIdValidation } from "lesan";
import { activeRoleMixin } from "@lib";

export const getLinkedContextValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
    }),
  });
