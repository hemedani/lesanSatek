import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  markAllNotificationsRead,
} from "../../correspondence/service.ts";

export const markAllReadFn: ActFn = async () => {
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return { updated: await markAllNotificationsRead(actor) };
};
