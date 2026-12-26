import { BadgeCheck, BookMarked, ExternalLink, FlaskConical, Info, Sparkles } from 'lucide-react';
import type { ChatMessage, Citation } from '../../types';
import { formatTime } from '../../lib/format';
import { APP_NAME, isOriginalGuideNote } from '../../lib/brand';
import { cn } from '../../lib/cn';
import { Markdown } from '../ui/Markdown';

export function isSyntheticCitation(citation: Citation): boolean {
  if (citation.synthetic === true) return true;
  if (citation.synthetic === false) return false;
 const note = citation.note ?? '';
 const reference = citation.url || citation.reference || '';
  return (
    /synthetic/i.test(note) ||
    /\(not bis\)/i.test(citation.label) ||
    /\.invalid(?:[:/]|$)/i.test(reference)
  );
}

function isOriginalGuideCitation(citation: Citation): boolean {
  if (isSyntheticCitation(citation)) return false;
  if (citation.original === true) return true;
  return isOriginalGuideNote(citation.note);
}

function isVerifiedCatalogueCitation(citation: Citation): boolean {
  if (isSyntheticCitation(citation) || isOriginalGuideCitation(citation)) return false;
 return /verified catalogue record/i.test(citation.note ?? '');
}

function isOfficialBisCitation(citation: Citation): boolean {
  if (isSyntheticCitation(citation) || isOriginalGuideCitation(citation)) return false;
 const reference = citation.url || citation.reference || '';
  try {
    const host = new URL(reference).hostname.toLowerCase();
 return host === 'bis.gov.in' || host.endsWith('.bis.gov.in');
  } catch {
    return false;
  }
}

function safeCitationUrl(citation: Citation): string {
 if (isSyntheticCitation(citation)) return '';
 const url = citation.url ?? '';
 if (!/^https:\/\//i.test(url) || /\.invalid(?:[:/]|$)/i.test(url)) return '';
  return url;
}

function dedupeCitations(citations: Citation[]): Citation[] {
  const seenIndexes = new Set<number>();
  const seenFallback = new Set<string>();
  const out: Citation[] = [];
  for (const citation of citations) {
    if (citation.index !== undefined) {
      if (seenIndexes.has(citation.index)) continue;
      seenIndexes.add(citation.index);
    } else {
 const key = `${citation.label}|${citation.reference}`;
      if (seenFallback.has(key)) continue;
      seenFallback.add(key);
    }
    out.push(citation);
  }
  return out;
}

function sourceLabel(citation: Citation): string {
 if (isSyntheticCitation(citation)) return 'Synthetic test document';
 if (isOriginalGuideCitation(citation)) return `${APP_NAME} original guide`;
 if (isVerifiedCatalogueCitation(citation)) return 'Verified catalogue record';
 if (isOfficialBisCitation(citation)) return 'Official BIS source';
 return 'Knowledge base source';
}

function displayNote(citation: Citation): string {
 const note = citation.note ?? '';
  if (!isSyntheticCitation(citation)) return note;
 return note.replace(/^synthetic test document\s*[—-]\s*not bis content\s*·?\s*/i, '').trim();
}

export function SourceTypeBadge({ citation }: { citation: Citation }) {
  if (isSyntheticCitation(citation)) {
    return (
 <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-warn-line bg-warn-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warn-strong ">
 <FlaskConical className="h-3 w-3" aria-hidden="true" />
        {sourceLabel(citation)}
      </span>
    );
  }
  if (isOriginalGuideCitation(citation)) {
    return (
 <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand-soft-line bg-brand-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-strong ">
 <BookMarked className="h-3 w-3" aria-hidden="true" />
        {sourceLabel(citation)}
      </span>
    );
  }
  if (isVerifiedCatalogueCitation(citation)) {
    return (
 <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success ">
 <BadgeCheck className="h-3 w-3" aria-hidden="true" />
        {sourceLabel(citation)}
      </span>
    );
  }
  if (isOfficialBisCitation(citation)) {
    return (
 <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success ">
 <BadgeCheck className="h-3 w-3" aria-hidden="true" />
        {sourceLabel(citation)}
      </span>
    );
  }
  return (
 <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-soft ">
      {sourceLabel(citation)}
    </span>
  );
}

interface CitationListProps {
  citations: Citation[];
  muted?: boolean;
}

/** Full source list used in the sources drawer and legacy notices. */
export function CitationList({ citations, muted = false }: CitationListProps) {
  const unique = dedupeCitations(citations);
  if (unique.length === 0) return null;

  return (
 <ol className="space-y-2.5">
      {unique.map((citation, index) => {
        const synthetic = isSyntheticCitation(citation);
        const safeUrl = safeCitationUrl(citation);
        const note = displayNote(citation);
        return (
          <li
 key={`${citation.index ?? 'x'}-${index}-${citation.label}`}
 className="rounded-xl border border-line/80 bg-surface p-3 "
          >
 <div className="flex items-start gap-2.5">
              <span
                className={cn(
 'mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1 text-[10px] font-bold text-white',
 synthetic ? 'bg-saffron-500' : 'bg-brand-600',
                )}
              >
                {citation.index ?? index + 1}
              </span>
 <div className="min-w-0 flex-1">
 <div className="flex flex-wrap items-center gap-1.5">
                  <p
                    className={cn(
 'break-words text-[13px] font-semibold leading-snug',
 muted ? 'text-ink-soft' : 'text-ink ',
                    )}
                  >
                    {citation.label}
                  </p>
                  <SourceTypeBadge citation={citation} />
                </div>
                {safeUrl ? (
                  <a
                    href={safeUrl}
 target="_blank"
 rel="noopener noreferrer"
 className="mt-1 inline-flex items-start gap-1 break-all text-[11px] leading-relaxed font-medium text-accent hover:underline "
                  >
                    <span>{citation.reference}</span>
 <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
 <p className="mt-1 break-words text-[11px] leading-relaxed text-ink-muted ">
 {synthetic ? 'Synthetic test document (no public link)' : citation.reference}
                  </p>
                )}
                {note ? (
 <p className="mt-1 text-[11px] leading-relaxed text-ink-subtle ">{note}</p>
                ) : null}
                {citation.passages && citation.passages.length > 0 ? (
 <ul className="mt-2 space-y-1.5 border-l-2 border-line pl-2.5 ">
                    {citation.passages.map((passage, passageIndex) => (
                      <li
 key={`${passage.heading}-${passageIndex}`}
 className="text-[11px] leading-relaxed text-ink-muted "
                      >
                        {passage.heading ? (
 <span className="font-semibold text-ink-soft ">
 {passage.heading}:{' '}
                          </span>
                        ) : null}
                        <span>{passage.excerpt}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

interface CitationStripProps {
  citations: Citation[];
  onViewSources: () => void;
}

/** Compact citations shown under each assistant answer. */
function CitationStrip({ citations, onViewSources }: CitationStripProps) {
  const unique = dedupeCitations(citations);
  if (unique.length === 0) return null;

  return (
 <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {unique.slice(0, 3).map((citation, index) => {
        const synthetic = isSyntheticCitation(citation);
        return (
          <button
 key={`${citation.index ?? 'x'}-${index}`}
 type="button"
            onClick={onViewSources}
            title={citation.label}
            className={cn(
 'inline-flex max-w-[230px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
              synthetic
 ? 'border-warn-line bg-warn-soft/70 text-warn-strong hover:bg-warn-soft-strong '
 : 'border-line bg-surface-muted text-ink-soft hover:bg-surface-inset ',
            )}
          >
            <span
              className={cn(
 'flex h-4 min-w-4 shrink-0 items-center justify-center rounded px-1 text-[9px] font-bold text-white',
 synthetic ? 'bg-saffron-500' : 'bg-brand-600',
              )}
            >
              {citation.index ?? index + 1}
            </span>
 <span className="truncate">{citation.label}</span>
 {synthetic ? <FlaskConical className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
          </button>
        );
      })}
      {unique.length > 3 ? (
 <span className="text-[11px] font-medium text-ink-subtle ">
          +{unique.length - 3} more
        </span>
      ) : null}
      <button
 type="button"
        onClick={onViewSources}
 className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-accent transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 "
      >
 <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
        View Sources
      </button>
    </div>
  );
}

/** Renders a user message, a grounded assistant answer, or a legacy system notice. */
export function ChatMessageItem({
  message,
  onViewSources,
}: {
  message: ChatMessage;
  onViewSources?: (citations: Citation[]) => void;
}) {
 if (message.role === 'notice') {
    return (
 <div className="animate-fade-in flex items-start gap-3.5">
 <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-warn-soft text-warn ring-1 ring-warn-line/80 ">
 <Info className="h-4 w-4" aria-hidden="true" />
        </span>
 <div className="min-w-0 max-w-2xl rounded-2xl rounded-tl-md border border-warn-line/70 bg-warn-soft/60 px-4 py-3 ">
 <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-warn-strong ">
            System notice
          </p>
 <p className="mt-1.5 text-[15px] leading-7 text-ink-soft ">{message.content}</p>
          {message.citations && message.citations.length > 0 ? (
 <div className="mt-3">
              <CitationList citations={message.citations} />
            </div>
          ) : null}
        </div>
      </div>
    );
  }

 if (message.role === 'assistant') {
    const citations = message.citations ?? [];
    return (
 <article className="animate-fade-in flex items-start gap-3.5 sm:gap-4">
 <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm shadow-brand-600/20">
 <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
 <div className="min-w-0 flex-1">
 <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
 <span className="text-[13px] font-bold text-ink ">{APP_NAME}</span>
 <span className="text-[11px] text-ink-subtle ">
              {formatTime(message.createdAt)}
            </span>
          </div>
          <Markdown
            content={message.content}
 className="mt-1.5"
            onCitationClick={() => onViewSources?.(citations)}
          />
          {citations.length > 0 ? (
            <CitationStrip citations={citations} onViewSources={() => onViewSources?.(citations)} />
          ) : null}
        </div>
      </article>
    );
  }

  return (
 <div className="animate-fade-in flex justify-end">
 <div className="max-w-[88%] sm:max-w-[78%]">
 <div className="rounded-2xl rounded-br-md bg-brand-600 px-4 py-2.5 text-[15px] leading-7 text-white shadow-sm shadow-brand-600/15">
 <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>
 <p className="mt-1 text-right text-[11px] text-ink-subtle ">
          {formatTime(message.createdAt)}
        </p>
      </div>
    </div>
  );
}
