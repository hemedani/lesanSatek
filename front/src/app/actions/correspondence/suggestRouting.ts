"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondence"]["suggestRouting"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const suggestRouting = async (
  data: SetInput,
) => runLesanAction("correspondence", "suggestRouting", data, undefined, 'خطا در انجام عملیات مکاتبه');
