/**
 * Shared schedule window helpers.
 *
 * Semantics match the project's existing datetime-local scheduling pattern
 * (flash sale start/end): values are stored as ISO-8601 UTC and compared
 * against Date.now(). The admin UI edits them through a native
 * `datetime-local` input, i.e. the admin browser's local timezone.
 */

export type SchedulePhase = 'always' | 'pending' | 'active' | 'expired';

export interface ScheduleStatus {
  /** True when the effect should render right now. */
  active: boolean;
  phase: SchedulePhase;
  startsAt: number | null;
  endsAt: number | null;
  /** True when an end date exists and has passed. */
  expired: boolean;
}

const toMs = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/** Evaluate a schedule window at a point in time (defaults to now). */
export function evaluateSchedule(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  now: number = Date.now()
): ScheduleStatus {
  const startsAt = toMs(startAt);
  const endsAt = toMs(endAt);

  if (startsAt === null && endsAt === null) {
    return { active: true, phase: 'always', startsAt, endsAt, expired: false };
  }
  if (endsAt !== null && now >= endsAt) {
    return { active: false, phase: 'expired', startsAt, endsAt, expired: true };
  }
  if (startsAt !== null && now < startsAt) {
    return { active: false, phase: 'pending', startsAt, endsAt, expired: false };
  }
  return { active: true, phase: 'active', startsAt, endsAt, expired: false };
}

/** `datetime-local` input value (local time) from a stored ISO UTC string. */
export function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

/** Stored ISO UTC string from a `datetime-local` input value (local time). */
export function fromDateTimeLocalValue(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Short human duration: "3d 4h", "2h 15m", "12m". */
export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export type ScheduleTone = 'success' | 'info' | 'warning' | 'muted' | 'danger';

export interface ScheduleLabel {
  label: string;
  tone: ScheduleTone;
}

/**
 * Human status line for the admin UI:
 * "Active now", "Starts in 2d 4h", "Ends in 3h 12m", "Expired".
 */
export function describeSchedule(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  now: number = Date.now()
): ScheduleLabel {
  const status = evaluateSchedule(startAt, endAt, now);

  if (status.phase === 'expired') {
    return { label: 'Expired', tone: 'danger' };
  }
  if (status.phase === 'pending' && status.startsAt !== null) {
    return { label: `Starts in ${formatDuration(status.startsAt - now)}`, tone: 'info' };
  }
  if (status.endsAt !== null) {
    return { label: `Ends in ${formatDuration(status.endsAt - now)}`, tone: 'success' };
  }
  return { label: 'Active now — no schedule', tone: 'success' };
}
