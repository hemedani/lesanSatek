"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondence"]["bulkAction"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const bulkAction = async (
  data: SetInput,
) => runLesanAction("correspondence", "bulkAction", data, undefined, 'خطا در انجام عملیات مکاتبه');
