import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  archiveCorrespondence,
  type ArchiveCorrespondenceInput,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../service.ts";

export const archiveFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id } = set as Record<string, unknown>;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await archiveCorrespondence(actor, {
    _id: String(_id),
    get,
  } as ArchiveCorrespondenceInput);
};
