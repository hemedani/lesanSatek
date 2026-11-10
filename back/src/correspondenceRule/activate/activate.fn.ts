import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  activateRule,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../../correspondence/service.ts";

export const activateFn: ActFn = async (body) => {
  const {
    set: { _id, active },
    get,
  } = body.details;
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await activateRule(actor, {
    _id: String(_id),
    active: active as boolean | undefined,
    get,
  });
};
