import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  bulkCorrespondenceAction,
  type BulkCorrespondenceActionInput,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../service.ts";

export const bulkActionFn: ActFn = async (body) => {
  const { set } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _ids, action, payload } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await bulkCorrespondenceAction(actor, {
    _ids: (_ids as unknown[]).map((id) => String(id)),
    action,
    payload,
  } as BulkCorrespondenceActionInput);
};
