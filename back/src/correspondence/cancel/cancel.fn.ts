import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  cancelCorrespondence,
  type CancelCorrespondenceInput,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../service.ts";

export const cancelFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, reason } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await cancelCorrespondence(actor, {
    _id: String(_id),
    reason: String(reason),
    get,
  } as CancelCorrespondenceInput);
};
