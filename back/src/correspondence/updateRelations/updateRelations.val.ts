import { array, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const updateRelationsValidator = () => {
  return object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      attachmentIds: optional(array(objectIdValidation)),
      tagIds: optional(array(objectIdValidation)),
      categoryId: optional(objectIdValidation),
      templateId: optional(objectIdValidation),
    }),
    get: selectStruct("correspondence", 2),
  });
};
