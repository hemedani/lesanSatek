"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceCategory"]["count"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const count = async (
  data: SetInput,
) => runLesanAction("correspondenceCategory", "count", data, undefined, 'خطا در انجام عملیات دسته\u200cبندی مکاتبه');
