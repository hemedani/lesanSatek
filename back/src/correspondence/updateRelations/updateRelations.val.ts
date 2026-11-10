import {
  array,
  nullable,
  object,
  objectIdValidation,
  optional,
} from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const updateRelationsValidator = () => {
  return object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      attachmentIds: optional(array(objectIdValidation)),
      tagIds: optional(array(objectIdValidation)),
      categoryId: optional(nullable(objectIdValidation)),
      templateId: optional(nullable(objectIdValidation)),
      replyToId: optional(nullable(objectIdValidation)),
    }),
    get: selectStruct("correspondence", 2),
  });
};
