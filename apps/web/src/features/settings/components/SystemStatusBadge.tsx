import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ShellIcon } from '@/app/layout/icons';
import { VisuallyHidden } from '@/ui';
import { useSystemSummary } from '../opsQueries';
import '../ops.css';

/** Tizim holati sahifasi (manba 01: 7 — «bosilsa Sozlamalar → Tizim holati»). */
const SYSTEM_PATH = '/settings/system';

/**
 * Yuqori paneldagi tizim holati belgisi (manba 01: 3.2 — faqat admin, faqat muammo bo'lsa: «⚠ 2»).
 * Manba — `GET /system/status/summary` (`monitor.read`), `monitor.updated` hodisasi bilan yangilanadi.
 */
export function SystemStatusBadge(): ReactNode {
  const { t } = useTranslation('shell');
  const navigate = useNavigate();
  const summary = useSystemSummary();
  const d = summary.data;
  const count = d ? d.crit + d.warn : 0;
  if (!d || (count === 0 && !d.stale)) return null;
  const label = `${t('topbar.systemStatus')}: ${count}`;
  return (
    <button
      type="button"
      className="system-status"
      data-status={d.crit > 0 || d.stale ? 'CRIT' : 'WARN'}
      title={label}
      onClick={() => void navigate(SYSTEM_PATH)}
    >
      <ShellIcon name="warning" />
      <span aria-hidden="true">{count > 0 ? count : '!'}</span>
      <VisuallyHidden>{label}</VisuallyHidden>
    </button>
  );
}
