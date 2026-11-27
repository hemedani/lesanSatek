"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceCategory"]["remove"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const remove = async (
  data: SetInput,
  getSelection: Record<string, unknown> = { success: 1 },
) => runLesanAction("correspondenceCategory", "remove", data, getSelection, 'خطا در انجام عملیات دسته\u200cبندی مکاتبه');
