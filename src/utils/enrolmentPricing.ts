export type BillingCycle = "monthly" | "termly" | "annually";

const ENROLMENT_TIERS = [
  { min: 1, max: 49, termly: 15000 },
  { min: 50, max: 100, termly: 20000 },
  { min: 101, max: 200, termly: 27000 },
  { min: 201, max: 350, termly: 40000 },
  { min: 351, max: 500, termly: 60000 },
  { min: 501, max: 750, termly: 80000 },
  { min: 751, max: 1000, termly: 100000 },
  { min: 1001, max: 1500, termly: 130000 },
  { min: 1501, max: 2000, termly: 160000 },
] as const;

export function getEnrolmentQuote(studentCount: number, billingCycle: BillingCycle) {
  if (!Number.isSafeInteger(studentCount) || studentCount < 1) return null;
  const tier = ENROLMENT_TIERS.find((item) => studentCount >= item.min && studentCount <= item.max);
  if (!tier) return { customPricingRequired: true as const, studentCount };
  const amount = billingCycle === "monthly"
    ? Math.ceil(tier.termly / 3)
    : billingCycle === "annually"
      ? Math.round(tier.termly * 3 * 0.9)
      : tier.termly;
  return {
    customPricingRequired: false as const,
    studentCount,
    minStudents: tier.min,
    maxStudents: tier.max,
    termlyAmount: tier.termly,
    amount,
    billingCycle,
    annualDiscountPercent: billingCycle === "annually" ? 10 : 0,
  };
}

export function formatNaira(amount: number) {
  return `₦${amount.toLocaleString("en-NG")}`;
}
