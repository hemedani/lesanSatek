import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  activateTemplate,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../../correspondence/service.ts";

export const activateFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, active } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await activateTemplate(actor, {
    _id: String(_id),
    active: active as boolean | undefined,
    get,
  });
};
