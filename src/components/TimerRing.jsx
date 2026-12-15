import React from 'react';
import { formatCountdown } from '../utils/format';
import { Clock, ShieldCheck, Timer } from 'lucide-react';

export default function TimerRing({ mode = 'countdown', remainingMs = 0, elapsedMs = 0, totalMs = 1, compact = false }) {
  const isStopwatch = mode === 'stopwatch';
  const displayMs = isStopwatch ? elapsedMs : remainingMs;

  const safeTotal = Math.max(1, totalMs || 1);
  const ratio = isStopwatch
    ? ((elapsedMs % 60000) / 60000)
    : Math.max(0, Math.min(1, remainingMs / safeTotal));
  const secondsLeft = Math.max(0, Math.ceil(remainingMs / 1000));

  const isCritical = !isStopwatch && secondsLeft <= 15;
  const isWarning = !isStopwatch && !isCritical && ratio <= 0.25;

  const strokeColor = isStopwatch
    ? 'stroke-emerald-500 dark:stroke-emerald-400'
    : isCritical
      ? 'stroke-rose-500'
      : isWarning
        ? 'stroke-amber-500'
        : 'stroke-indigo-500 dark:stroke-indigo-400';

  const textColor = isStopwatch
    ? 'text-emerald-600 dark:text-emerald-400'
    : isCritical
      ? 'text-rose-600 dark:text-rose-400'
      : isWarning
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-slate-900 dark:text-white';

  const badgeBg = isCritical
    ? 'bg-rose-500/10 border-rose-500/40 animate-urgent'
    : isWarning
      ? 'bg-amber-500/10 border-amber-500/30'
      : 'bg-white dark:bg-slate-900/90 border-slate-200 dark:border-slate-700/80';

  const size = compact ? 44 : 68;
  const strokeWidth = compact ? 4 : 5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = isStopwatch
    ? circumference * (1 - ratio)
    : circumference * (1 - ratio);

  return (
    <div
      className={`inline-flex items-center gap-3 rounded-2xl border px-3.5 py-2 shadow-sm transition-colors ${badgeBg}`}
      title={isStopwatch ? 'Server-synced stopwatch (No time limit — least time wins)' : 'Authoritative server-synchronized countdown'}
    >
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg className="-rotate-90" width={size} height={size}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-slate-200 dark:stroke-slate-800"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={`${strokeColor} transition-all duration-300`}
          />
        </svg>
        {isStopwatch ? (
          <Timer className={`absolute ${compact ? 'h-4 w-4' : 'h-5 w-5'} ${textColor}`} />
        ) : (
          <Clock className={`absolute ${compact ? 'h-4 w-4' : 'h-5 w-5'} ${textColor}`} />
        )}
      </div>

      <div className="flex flex-col">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <span>{isStopwatch ? 'Elapsed (No Limit)' : 'Time Left'}</span>
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
        </div>
        <div className={`font-mono-tabular ${compact ? 'text-xl' : 'text-2xl sm:text-3xl'} font-bold leading-none ${textColor}`}>
          {formatCountdown(displayMs)}
        </div>
      </div>
    </div>
  );
}
