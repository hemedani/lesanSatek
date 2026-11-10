import {
  array,
  boolean,
  enums,
  object,
  objectIdValidation,
  optional,
} from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { notification_channel_array, notification_status_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const getsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      userId: optional(objectIdValidation),
      unread: optional(boolean()),
      status: optional(array(enums(notification_status_array))),
      channel: optional(enums(notification_channel_array)),
      correspondenceId: optional(objectIdValidation),
    }),
    get: selectStruct("correspondenceNotification", 2),
  });
