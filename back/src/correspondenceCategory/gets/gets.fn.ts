import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  listCategories,
} from "../../correspondence/service.ts";

export const getsFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, ...filter } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await listCategories(
    actor,
    { ...filter, get } as Parameters<typeof listCategories>[1],
  );
};
