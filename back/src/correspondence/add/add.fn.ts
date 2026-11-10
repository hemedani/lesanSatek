import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceRelationInput,
  type CorrespondenceUser,
  createCorrespondence,
} from "../service.ts";

export const addFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, ...input } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await createCorrespondence(actor, {
    ...input,
    get,
  } as unknown as CorrespondenceRelationInput);
};
