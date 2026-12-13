export type EduTrackBillingCycle = "monthly" | "termly" | "annually";

export const ENROLMENT_PRICE_TIERS = [
  { minStudents: 1, maxStudents: 49, termlyAmount: 15000 },
  { minStudents: 50, maxStudents: 100, termlyAmount: 20000 },
  { minStudents: 101, maxStudents: 200, termlyAmount: 27000 },
  { minStudents: 201, maxStudents: 350, termlyAmount: 40000 },
  { minStudents: 351, maxStudents: 500, termlyAmount: 60000 },
  { minStudents: 501, maxStudents: 750, termlyAmount: 80000 },
  { minStudents: 751, maxStudents: 1000, termlyAmount: 100000 },
  { minStudents: 1001, maxStudents: 1500, termlyAmount: 130000 },
  { minStudents: 1501, maxStudents: 2000, termlyAmount: 160000 },
] as const;

export function getEnrolmentPrice(
  studentCount: number,
  billingCycle: EduTrackBillingCycle
): number | null {
  if (!Number.isSafeInteger(studentCount) || studentCount < 1) return null;
  const tier = ENROLMENT_PRICE_TIERS.find(
    (item) => studentCount >= item.minStudents && studentCount <= item.maxStudents
  );
  if (!tier) return null;
  if (billingCycle === "monthly") return Math.ceil(tier.termlyAmount / 3);
  if (billingCycle === "termly") return tier.termlyAmount;
  return Math.round(tier.termlyAmount * 3 * 0.9);
}
