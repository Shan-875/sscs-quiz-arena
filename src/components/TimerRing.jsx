import React from 'react';
import { formatCountdown } from '../utils/format';
import { Clock } from 'lucide-react';

export default function TimerRing({ mode = 'countdown', remainingMs = 0, elapsedMs = 0, totalMs = 1 }) {
  const isStopwatch = mode === 'stopwatch';
  const displayMs = isStopwatch ? elapsedMs : remainingMs;

  const safeTotal = Math.max(1, totalMs || 1);
  const ratio = isStopwatch ? 1 : Math.max(0, Math.min(1, remainingMs / safeTotal));
  const secondsLeft = Math.max(0, Math.ceil(remainingMs / 1000));

  const isCritical = !isStopwatch && secondsLeft <= 15;
  const isWarning = !isStopwatch && !isCritical && ratio <= 0.25;

  const boxStyle = isCritical
    ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300'
    : isWarning
      ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
      : 'border-slate-300 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-md border px-3 py-1.5 ${boxStyle}`}
      title={isStopwatch ? 'Server-verified elapsed examination time' : 'Server-verified remaining time'}
    >
      <Clock className="h-4 w-4 shrink-0 opacity-75" />
      <div className="leading-tight">
        <div className="text-[10px] font-semibold uppercase tracking-wider opacity-75">
          {isStopwatch ? 'Elapsed Time' : 'Time Remaining'}
        </div>
        <div className="font-mono-tabular text-lg font-semibold leading-none sm:text-xl">
          {formatCountdown(displayMs)}
        </div>
      </div>
    </div>
  );
}
