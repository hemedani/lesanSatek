import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  countNotifications,
} from "../../correspondence/service.ts";

export const countFn: ActFn = async (body) => {
  const { set } = body.details;
  const { activeRoleId: _activeRoleId, ...filter } = set as Record<
    string,
    unknown
  >;
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return {
    qty: await countNotifications(
      actor,
      filter as Parameters<typeof countNotifications>[1],
    ),
  };
};
