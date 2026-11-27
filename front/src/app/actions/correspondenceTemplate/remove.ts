"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceTemplate"]["remove"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const remove = async (
  data: SetInput,
  getSelection: Record<string, unknown> = { success: 1 },
) => runLesanAction("correspondenceTemplate", "remove", data, getSelection, 'خطا در انجام عملیات قالب مکاتبه');
