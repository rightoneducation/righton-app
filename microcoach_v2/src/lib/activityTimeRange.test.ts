import { IActivityContent } from './ActivityContentModels';
import activityTimeRange from './activityTimeRange';

const withDurations = (facilitate: string, discussion: string) =>
  ({
    durations: { beforeClass: '5 min', facilitate, discussion },
  }) as IActivityContent;

describe('activityTimeRange', () => {
  it('buckets the steps plus the discussion into the doc ranges', () => {
    expect(activityTimeRange(withDurations('3 min', '2 min'))).toBe('0-5 min');
    expect(activityTimeRange(withDurations('4 min', '2 min'))).toBe('5-10 min');
    expect(activityTimeRange(withDurations('7 min', '3 min'))).toBe('5-10 min');
    expect(activityTimeRange(withDurations('9 min', '3 min'))).toBe('10-15 min');
    expect(activityTimeRange(withDurations('10 min', '5 min'))).toBe('10-15 min');
  });

  it('shows no tag rather than an exact time', () => {
    expect(activityTimeRange(null)).toBeNull();
    expect(activityTimeRange(withDurations('12 min', '5 min'))).toBeNull();
    expect(activityTimeRange(withDurations('', '3 min'))).toBeNull();
  });
});
