"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondence"]["getStats"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

// `correspondence.getStats` declares `get` as `never`, so no projection may be
// sent — passing `undefined` makes `runLesanAction` omit the key entirely.
export const getStats = async (
  data: SetInput,
) => runLesanAction("correspondence", "getStats", data, undefined, 'خطا در انجام عملیات مکاتبه');
