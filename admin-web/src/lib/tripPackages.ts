/** One thing in a plan, in the shape the app reads (TripPackageStep in its src/types.ts). */
export type PlanStep = {
  title: string;
  description?: string | null;
  time?: string | null;
  /** From 1. Missing in plans written without days. */
  day?: number | null;
};

/** The last day of a plan. 0 when nothing in it has a day. */
export const planDays = (steps: PlanStep[]) => steps.reduce((last, s) => Math.max(last, s.day ?? 0), 0);

/** The app shows a time only when it starts like this: "8:30 م". */
export const isClockTime = (time: string) => /^\d{1,2}:\d{2}/.test(time);

/** Steps as they are stored: what is empty is left out, and anything else a step had stays. */
export function cleanSteps(steps: PlanStep[]): PlanStep[] {
  return steps
    .filter((s) => s.title.trim() || s.time?.trim() || s.description?.trim())
    .map(({ title, time, description, day, ...rest }) => ({
      ...rest,
      title: title.trim(),
      ...(time?.trim() ? { time: time.trim() } : {}),
      ...(description?.trim() ? { description: description.trim() } : {}),
      ...(day ? { day } : {}),
    }));
}
