import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  runCorrespondenceAutomationForActor,
} from "../service.ts";

export const runAutomationFn: ActFn = async (body) => {
  const {
    set: { organizationId, dueSoonDays, now },
  } = body.details;
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await runCorrespondenceAutomationForActor(actor, {
    organizationId: String(organizationId),
    dueSoonDays: dueSoonDays as number | undefined,
    now: now as Date | undefined,
  });
};
