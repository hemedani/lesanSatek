/**
 * Correspondence rule evaluation stub.
 *
 * Task 10 replaces this no-op with the real deterministic rule engine. Until
 * then it must remain side-effect free and never throw: the create service
 * wraps every call in try/catch so rule failures cannot fail document creation.
 */

export type RuleContext = {
  organizationId?: string;
  direction?: string;
  type?: string;
  priority?: string;
  confidentiality?: string;
  subject?: string;
  content?: string;
  summary?: string;
  senderUnitId?: string;
  attachmentCount?: number;
  [key: string]: unknown;
};

export type AppliedRuleAction = {
  type: string;
  params?: Record<string, unknown>;
};

export type CorrespondenceRuleEvaluation = {
  matchedRuleIds: string[];
  appliedActions: AppliedRuleAction[];
  errors: string[];
};

export const evaluateCorrespondenceRules = (
  _input: RuleContext,
): CorrespondenceRuleEvaluation => ({
  matchedRuleIds: [],
  appliedActions: [],
  errors: [],
});
