import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  removeCorrespondenceLink,
} from "../../correspondence/service.ts";

export const removeFn: ActFn = async (body) => {
  const {
    set: { _id, hardCascade },
  } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await removeCorrespondenceLink(actor, {
    _id: String(_id),
    hardCascade: hardCascade as boolean | undefined,
  });
};
