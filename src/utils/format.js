export function formatCountdown(ms) {
  const safe = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationPrecise(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  const safe = Math.max(0, ms);
  const totalSeconds = safe / 1000;
  if (totalSeconds < 60) {
    return `${totalSeconds.toFixed(2)}s`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const remSecs = (totalSeconds % 60).toFixed(2).padStart(5, '0');
  return `${mins}m ${remSecs}s`;
}

export function formatMinutesAndSeconds(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  const safe = Math.max(0, ms);
  const totalSeconds = Math.floor(safe / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins} min ${String(secs).padStart(2, '0')} sec`;
}

export function formatMinutesDecimal(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '';
  const mins = Math.max(0, ms) / 60000;
  return `${mins.toFixed(2)} min`;
}

export function formatSecondsHuman(seconds) {
  if (!seconds) return '0s';
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m} min` : `${m}m ${s}s`;
}

export function formatDateTime(iso) {
  if (!iso) return 'Always open';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTimeWithSeconds(msOrIso) {
  if (msOrIso === null || msOrIso === undefined || msOrIso === '') return '—';
  const d = new Date(msOrIso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function toLocalDatetimeInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
