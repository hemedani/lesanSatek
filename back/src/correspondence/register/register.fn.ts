import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  registerCorrespondence,
  type RegisterCorrespondenceInput,
} from "../service.ts";

export const registerFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, number, date } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await registerCorrespondence(actor, {
    _id: String(_id),
    number: number as string | undefined,
    date: date as string | Date | undefined,
    get,
  } as RegisterCorrespondenceInput);
};
