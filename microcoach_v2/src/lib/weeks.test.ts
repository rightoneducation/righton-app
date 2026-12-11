import { Translate } from './activityMarks';
import {
  currentSchoolWeek,
  formatSchoolWeek,
  formatWeekRange,
  listedWeekOf,
  schoolWeekNumber,
  schoolWeeks,
  startOfWeek,
  weekOf,
} from './weeks';

// Echoes the key and its options so the assembled label can be checked.
const t: Translate = (key, options) => `${key}|${options?.number}|${options?.range}`;

describe('schoolWeeks', () => {
  it('is the configured list: the Wave 2 pilot weeks, Jan 4 to Feb 15', () => {
    const weeks = schoolWeeks();
    expect(weeks).toHaveLength(7);
    expect(weeks[0]).toBe('2027-01-04');
    expect(weeks[6]).toBe('2027-02-15');
  });

  it('numbers them from the school year Week 1 (Aug 24 2026)', () => {
    expect(schoolWeekNumber('2026-08-24')).toBe(1);
    expect(schoolWeekNumber('2027-01-04')).toBe(20);
  });

  it('crosses the November DST change without skipping a week', () => {
    expect(schoolWeekNumber('2026-11-02')).toBe(11);
    expect(schoolWeekNumber('2026-11-09')).toBe(12);
  });
});

describe('startOfWeek / weekOf', () => {
  it('puts Sunday in the week that began the Monday before', () => {
    expect(weekOf('2026-10-25')).toBe('2026-10-19');
  });

  it('keeps Monday in its own week', () => {
    expect(weekOf('2026-10-19')).toBe('2026-10-19');
  });

  it('reads a bare day as local, not UTC', () => {
    expect(startOfWeek(new Date(2026, 9, 19)).getDate()).toBe(19);
    expect(weekOf('2026-10-19')).toBe('2026-10-19');
  });
});

describe('currentSchoolWeek', () => {
  it('is the listed week containing now', () => {
    expect(currentSchoolWeek(new Date(2027, 0, 20))).toBe('2027-01-18');
  });

  it('is the first listed week before the list starts', () => {
    expect(currentSchoolWeek(new Date(2026, 11, 10))).toBe('2027-01-04');
  });

  it('is the last listed week after the list ends', () => {
    expect(currentSchoolWeek(new Date(2027, 2, 1))).toBe('2027-02-15');
  });
});

describe('listedWeekOf', () => {
  it('is the listed week containing now', () => {
    expect(listedWeekOf(new Date(2027, 0, 10))).toBe('2027-01-04');
  });

  it('is null outside the list, so the upload reads "Select a week"', () => {
    expect(listedWeekOf(new Date(2026, 11, 10))).toBeNull();
    expect(listedWeekOf(new Date(2027, 2, 1))).toBeNull();
  });
});

describe('formatWeekRange / formatSchoolWeek', () => {
  it('formats a week inside one month as "Oct 19-23"', () => {
    expect(formatWeekRange('2026-10-19', 'en')).toBe('Oct 19-23');
  });

  it('formats a week across a month as "Sep 28 - Oct 2"', () => {
    expect(formatWeekRange('2026-09-28', 'en')).toBe('Sep 28 - Oct 2');
  });

  it('passes the number and range to the label key', () => {
    expect(formatSchoolWeek('2026-10-19', t, 'en')).toBe(
      'dashboard.weekOption|9|Oct 19-23',
    );
    expect(
      formatSchoolWeek('2026-12-21', t, 'en', 'weeklyProgress.weekHeading'),
    ).toBe('weeklyProgress.weekHeading|18|Dec 21-25');
  });
});
