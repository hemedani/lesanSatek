import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  sendCorrespondence,
  type SendCorrespondenceInput,
} from "../service.ts";

export const sendFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, note } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await sendCorrespondence(actor, {
    _id: String(_id),
    note: note as string | undefined,
    get,
  } as SendCorrespondenceInput);
};
