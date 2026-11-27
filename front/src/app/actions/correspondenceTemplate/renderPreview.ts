"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceTemplate"]["renderPreview"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
  /**
   * Open `placeholder → value` map used to render the template preview.
   *
   * The backend validator accepts it as a loose record (`optional(any())`), so the
   * generated declaration omits it — the type generator has no branch for `any()`.
   * Declaring it here keeps the call sites type-safe without loosening the action.
   */
  values?: Record<string, string>;
};

export const renderPreview = async (
  data: SetInput,
) => runLesanAction("correspondenceTemplate", "renderPreview", data, undefined, 'خطا در انجام عملیات قالب مکاتبه');
