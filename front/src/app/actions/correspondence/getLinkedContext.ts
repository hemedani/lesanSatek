"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondence"]["getLinkedContext"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const getLinkedContext = async (
  data: SetInput,
) => runLesanAction("correspondence", "getLinkedContext", data, undefined, 'خطا در انجام عملیات مکاتبه');
