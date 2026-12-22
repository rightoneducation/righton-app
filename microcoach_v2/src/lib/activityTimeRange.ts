import { IActivityContent } from './ActivityContentModels';

/**
 * The time tag teachers see: one of the Activity Templates doc's ranges
 * ("10-15 min", as in Figma), never an exact minute count (QA #2932).
 *
 * Computed from the stored durations rather than read from `classRange`, so
 * activities generated before that field existed get a range too. The total is
 * the pipeline's own (`toStoredDurations`): the steps plus the longest
 * discussion question. The bucket bounds match its `classTimeRange`: the
 * ranges share their end points, so each total takes the range it ends.
 */
const RANGES = [
  { max: 5, label: '0-5 min' },
  { max: 10, label: '5-10 min' },
  { max: 15, label: '10-15 min' },
];

export default function activityTimeRange(
  content: IActivityContent | null | undefined,
): string | null {
  if (!content) return null;
  const total =
    parseInt(content.durations.facilitate, 10) +
    parseInt(content.durations.discussion, 10);
  // Unparseable or over the top range: no supported range describes it.
  if (!Number.isFinite(total) || total <= 0) return null;
  return RANGES.find((range) => total <= range.max)?.label ?? null;
}
