import { useState } from 'react';
import { ExternalLink, FolderTree, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import type { KbSource, SourceStatus } from '../../lib/kbAdmin';
import {
  SOURCE_STATUS_LABELS,
  formatTimestamp,
  isValidHttpsUrl,
} from '../../lib/knowledge';
import { normalizeLegacyBrandText } from '../../lib/brand';

interface KnowledgeSourceCardProps {
  source: KbSource;
  busy: boolean;
  onManagePaths: (source: KbSource) => void;
  onEdit: (source: KbSource) => void;
  onApprove: (source: KbSource) => void;
  onPause: (source: KbSource) => void;
  onDelete: (source: KbSource) => void;
}

const STATUS_TONES: Record<SourceStatus, BadgeTone> = {
  draft: 'neutral',
  approved: 'brand',
  paused: 'saffron',
};

export function KnowledgeSourceCard({
  source,
  busy,
  onManagePaths,
  onEdit,
  onApprove,
  onPause,
  onDelete,
}: KnowledgeSourceCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const displayName = normalizeLegacyBrandText(source.name);
  const displayReviewNote = normalizeLegacyBrandText(source.review_note);
  const displayAttributionName = normalizeLegacyBrandText(source.attribution_name);
  const displayAttributionText = normalizeLegacyBrandText(source.attribution_text);
  const counts = source.path_counts;
  const pathSummary = [
    { label: 'Paths', value: counts.total },
    { label: 'Approved', value: counts.approved },
    { label: 'Pending', value: counts.pending },
    { label: 'Rejected', value: counts.rejected },
  ];

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words font-display text-base font-bold text-slate-900">{displayName}</h3>
          <p className="mt-0.5 break-all text-xs font-medium text-slate-400">
            www.bis.gov.in · Supabase source record
          </p>
        </div>
        <Badge tone={STATUS_TONES[source.status]}>{SOURCE_STATUS_LABELS[source.status]}</Badge>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" aria-label="Path counts">
        {pathSummary.map((item) => (
          <span
            key={item.label}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500"
          >
            <span className="font-semibold text-slate-700">{item.label}:</span> {item.value}
          </span>
        ))}
      </div>

      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Review note</dt>
          <dd
            className={
              displayReviewNote
                ? 'mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-slate-700'
                : 'mt-1 text-sm leading-relaxed text-saffron-800'
            }
          >
            {displayReviewNote ||
              'Not recorded. A review note is an internal note only. It is not permission evidence.'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Attribution</dt>
          {displayAttributionName || displayAttributionText ? (
            <dd className="mt-1 space-y-1 text-sm leading-relaxed text-slate-700">
              {displayAttributionName ? (
                <p className="break-words font-semibold text-slate-800">{displayAttributionName}</p>
              ) : null}
              {displayAttributionText ? (
                <p className="whitespace-pre-line break-words">{displayAttributionText}</p>
              ) : null}
            </dd>
          ) : (
            <dd className="mt-1 text-sm leading-relaxed text-saffron-800">
              Not recorded. Attribution is required before this source can be approved or paused.
            </dd>
          )}
          <dd className="mt-2 text-xs text-slate-500">
            {source.terms_url ? (
              isValidHttpsUrl(source.terms_url) ? (
                <a
                  href={source.terms_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-start gap-1 break-all rounded font-semibold text-brand-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                >
                  <span className="min-w-0 break-all">{source.terms_url}</span>
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                source.terms_url
              )
            ) : (
              'Terms or copyright page not recorded.'
            )}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-2" aria-label="Source settings">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
          <span className="font-semibold text-slate-700">PDF collection:</span> Disabled
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
          <span className="font-semibold text-slate-700">Crawler:</span> Not implemented
        </span>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="text-[11px] leading-relaxed text-slate-400">
          Created {formatTimestamp(source.created_at)} · Updated {formatTimestamp(source.updated_at)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => onManagePaths(source)} disabled={busy}>
            <FolderTree className="h-3.5 w-3.5" aria-hidden="true" /> Manage paths
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onEdit(source)} disabled={busy}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
          </Button>
          {source.status === 'approved' ? (
            <Button variant="secondary" size="sm" onClick={() => onPause(source)} disabled={busy}>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" /> Pause
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => onApprove(source)} disabled={busy}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" /> Approve
            </Button>
          )}
          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirmDelete(true)}
            disabled={busy}
            aria-label={`Delete ${displayName}`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
          </Button>
        </div>
      </div>

      {confirmDelete ? (
        <div
          role="group"
          aria-label={`Confirm delete of ${displayName}`}
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5"
        >
          <p className="text-xs font-semibold leading-relaxed text-rose-800">
            Delete this source from Supabase? Its paths are also deleted. Delete is blocked if ingestion runs or
            documents exist.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setConfirmDelete(false);
                onDelete(source);
              }}
              disabled={busy}
            >
              Delete source
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
