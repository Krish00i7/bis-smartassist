import { BookMarked, FlaskConical, Quote, ShieldCheck, X } from 'lucide-react';
import type { Citation } from '../../types';
import { CitationList } from './ChatMessageItem';

interface SourcesPanelProps {
  citations?: Citation[];
  onClose: () => void;
}

/** Optional right-side drawer that lists the sources for an answer. */
export function SourcesPanel({ citations, onClose }: SourcesPanelProps) {
  const list = citations ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <BookMarked className="h-4 w-4 text-brand-600 dark:text-brand-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">Sources</h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            {list.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sources"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:hover:bg-slate-800 dark:hover:text-slate-300"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto p-4">
        {list.length > 0 ? (
          <CitationList citations={list} />
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/50">
            <Quote className="h-4 w-4 text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">No sources for this answer</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              No retrieved document supported the answer. The assistant does not show unrelated documents as
              evidence.
            </p>
          </div>
        )}

        <div className="mt-5 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-[11px] leading-relaxed text-slate-500 dark:border-slate-700/80 dark:bg-slate-900/50 dark:text-slate-400">
          <p className="flex items-start gap-1.5">
            <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-saffron-500" aria-hidden="true" />
            <span>
              <span className="font-semibold text-slate-600 dark:text-slate-300">Synthetic test documents</span>{' '}
              are demo data, not BIS information. They have no public link.
            </span>
          </p>
          <p className="flex items-start gap-1.5">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
            <span>
              <span className="font-semibold text-slate-600 dark:text-slate-300">Official BIS sources</span>{' '}
              link directly to bis.gov.in.
            </span>
          </p>
          <p className="flex items-start gap-1.5">
            <BookMarked className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-500" aria-hidden="true" />
            <span>
              <span className="font-semibold text-slate-600 dark:text-slate-300">BIS SmartAssist original guides</span>{' '}
              are written by BIS SmartAssist and link to an official BIS reference page. They are not official BIS text.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
