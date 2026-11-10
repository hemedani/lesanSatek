import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  listNotifications,
} from "../../correspondence/service.ts";

export const getsFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRoleId: _activeRoleId, ...filter } = set as Record<
    string,
    unknown
  >;
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await listNotifications(
    actor,
    { ...filter, get } as Parameters<typeof listNotifications>[1],
  );
};
