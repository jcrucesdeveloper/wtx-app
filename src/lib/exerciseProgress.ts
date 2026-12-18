/**
 * Estimated one-rep max by the Epley formula, `w × (1 + reps / 30)`. A single
 * is its own max, so one rep returns the weight unchanged. Rounded to one
 * decimal: plates come in 1.25 kg / 2.5 lb steps, so more is noise.
 */
export function estimatedOneRepMax(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0
  if (reps === 1) return weight
  return Math.round(weight * (1 + reps / 30) * 10) / 10
}
