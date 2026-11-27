"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceNotification"]["count"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const count = async (
  data: SetInput,
) => runLesanAction("correspondenceNotification", "count", data, undefined, 'خطا در دریافت اعلان\u200cها');
