import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  testRule,
} from "../../correspondence/service.ts";

export const testFn: ActFn = async (body) => {
  const {
    set: { _id, context },
    get,
  } = body.details;
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await testRule(actor, {
    _id: String(_id),
    context: context as Parameters<typeof testRule>[1]["context"],
    get,
  });
};
