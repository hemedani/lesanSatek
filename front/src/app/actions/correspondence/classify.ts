"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondence"]["classify"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const classify = async (
  data: SetInput,
) => runLesanAction("correspondence", "classify", data, undefined, 'خطا در انجام عملیات مکاتبه');
