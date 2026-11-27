"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceRouting"]["getMyTasks"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const getMyTasks = async (
  data: SetInput,
) => runLesanAction("correspondenceRouting", "getMyTasks", data, undefined, 'خطا در انجام عملیات ارجاع');
