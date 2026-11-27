"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondence"]["runAutomation"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const runAutomation = async (
  data: SetInput,
) => runLesanAction("correspondence", "runAutomation", data, undefined, 'خطا در انجام عملیات مکاتبه');
