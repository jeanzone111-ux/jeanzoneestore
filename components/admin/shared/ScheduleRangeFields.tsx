'use client';

import { describeSchedule, fromDateTimeLocalValue, toDateTimeLocalValue } from '@/lib/effects/schedule';

export interface ScheduleRangeFieldsProps {
  startAt: string | null;
  endAt: string | null;
  onChange: (next: { start_at: string | null; end_at: string | null }) => void;
  /** Clock from useScheduleNow; null until the client hydrates. */
  now: number | null;
  disabled?: boolean;
  /** Optional presets shown above the inputs. */
  showPresets?: boolean;
}

const inputClass =
  'w-full px-3 py-2 border rounded-xl bg-white dark:bg-[#16162a] text-gray-900 dark:text-white text-sm min-h-[44px] focus:outline-none focus:border-[#e94560]';

function buildPreset(days: number): { start_at: string; end_at: string } {
  const now = Date.now();
  return {
    start_at: new Date(now).toISOString(),
    end_at: new Date(now + days * 24 * 60 * 60 * 1000).toISOString(),
  };
}

/**
 * Shared schedule editor for time-windowed features.
 * Storage format is ISO-8601 UTC; editing uses native datetime-local
 * (the admin browser's local timezone) — the project's existing convention.
 *
 * Validation: an end before the start is highlighted here and rejected by the
 * strict client/server validator before anything is saved.
 */
export function ScheduleRangeFields({
  startAt,
  endAt,
  onChange,
  now,
  disabled = false,
  showPresets = true,
}: ScheduleRangeFieldsProps) {
  const startValue = toDateTimeLocalValue(startAt);
  const endValue = toDateTimeLocalValue(endAt);

  const invalidRange = Boolean(
    startValue && endValue && new Date(endValue).getTime() <= new Date(startValue).getTime()
  );

  const status = invalidRange || now === null ? null : describeSchedule(startAt, endAt, now);
  const toneClass =
    status?.tone === 'danger'
      ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30'
      : status?.tone === 'info'
        ? 'text-blue-600 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30'
        : status?.tone === 'success'
          ? 'text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-950/30'
          : 'text-gray-500 bg-gray-50 dark:bg-white/5';

  const applyPreset = (days: number) => onChange(buildPreset(days));

  return (
    <div className="space-y-3">
      {showPresets && (
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: '+7 days', days: 7 },
            { label: '+14 days', days: 14 },
            { label: '+30 days', days: 30 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={disabled}
              onClick={() => applyPreset(preset.days)}
              className="px-2.5 py-1.5 text-[11px] font-bold rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#111124] text-gray-700 dark:text-gray-300 hover:border-[#e94560] hover:text-[#e94560] transition-colors disabled:opacity-40 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ start_at: null, end_at: null })}
            className="px-2.5 py-1.5 text-[11px] font-bold rounded-lg border border-dashed border-gray-300 dark:border-gray-700 text-gray-500 hover:text-red-500 transition-colors disabled:opacity-40 cursor-pointer"
          >
            No schedule
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1.5">
          <span className="block text-[11px] font-bold text-gray-600 dark:text-gray-300">Starts (optional)</span>
          <input
            type="datetime-local"
            value={startValue}
            disabled={disabled}
            onChange={(e) => onChange({ start_at: fromDateTimeLocalValue(e.target.value), end_at: endAt })}
            className={`${inputClass} ${invalidRange ? 'border-red-500' : 'border-gray-300 dark:border-gray-700'}`}
          />
        </label>
        <label className="space-y-1.5">
          <span className="block text-[11px] font-bold text-gray-600 dark:text-gray-300">Ends (optional)</span>
          <input
            type="datetime-local"
            value={endValue}
            disabled={disabled}
            onChange={(e) => onChange({ start_at: startAt, end_at: fromDateTimeLocalValue(e.target.value) })}
            className={`${inputClass} ${invalidRange ? 'border-red-500' : 'border-gray-300 dark:border-gray-700'}`}
          />
        </label>
      </div>

      {invalidRange ? (
        <p className="text-[11px] font-bold text-red-600 dark:text-red-400">
          End date must be after the start date.
        </p>
      ) : status ? (
        <p className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-bold ${toneClass}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          {status.label}
        </p>
      ) : null}
      <p className="text-[10px] text-gray-400 dark:text-gray-500 font-semibold">
        Times use your browser timezone. No schedule = always on while enabled.
      </p>
    </div>
  );
}
