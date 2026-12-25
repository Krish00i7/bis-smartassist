import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  GitCompareArrows,
  Globe2,
  Info,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Badge } from '../ui/Badge';

const LANGUAGE_CHIPS = ['English', 'हिन्दी', 'বাংলা', 'தமிழ்'];

/**
 * Decorative product preview for the hero. It mirrors the live workspace:
 * catalogue records link to official BIS pages and answers carry citations.
 */
export function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[500px]">
      <div
        className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-brand-100/80 via-white to-saffron-100/70 blur-2xl"
        aria-hidden="true"
      />
      <div
        className="absolute -right-4 -top-4 -z-10 h-28 w-28 rounded-full border border-dashed border-saffron-300/70"
        aria-hidden="true"
      />

      <div className="relative rounded-[28px] border border-slate-200/90 bg-white/95 p-4 shadow-2xl shadow-brand-950/10 backdrop-blur sm:p-5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[13px] font-bold text-slate-900">Standards workspace</p>
              <p className="text-[11px] text-slate-400">Live workspace</p>
            </div>
          </div>
          <Badge tone="success">Verified catalogue</Badge>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-500">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="flex-1 truncate">IS 456 concrete</span>
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-400">
            BIS
          </span>
        </div>

        <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-brand-50 px-2 py-1 font-mono text-[11px] font-bold text-brand-700">
              IS 456:2000
            </span>
            <Badge tone="success">Published</Badge>
            <span className="ml-auto text-[11px] font-medium text-slate-400">Construction &amp; Materials</span>
          </div>
          <p className="mt-2.5 font-display text-base font-bold text-slate-900">
            Plain and reinforced concrete - Code of practice
          </p>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
            Verified catalogue metadata with an official BIS reference page.
          </p>
          <div className="mt-3.5 flex items-center gap-2 border-t border-slate-100 pt-3">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1.5 text-[11px] font-semibold text-brand-700">
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" /> Save
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600">
              <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" /> Compare
            </span>
            <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700">
              View <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
        </div>

        <div className="mt-3 rounded-2xl border border-brand-100 bg-brand-50/50 p-3.5">
          <div className="flex items-start gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-brand-600 ring-1 ring-brand-100">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-brand-900">Ask in your language</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                “Explain this record in simple Hindi.”
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-dashed border-brand-200 bg-white/80 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-500" aria-hidden="true" />
            Answers use the original guides, indexed sources, and verified catalogue records with citations.
          </div>
        </div>
      </div>

      <div className="absolute -bottom-24 -left-5 hidden w-[236px] rounded-2xl border border-slate-200 bg-white/95 p-3.5 shadow-xl shadow-brand-950/10 backdrop-blur sm:block lg:-left-9">
        <p className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <Globe2 className="h-4 w-4 text-brand-600" aria-hidden="true" /> Answer language
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {LANGUAGE_CHIPS.map((language, index) => (
            <span
              key={language}
              className={
                index === 1
                  ? 'rounded-full bg-brand-600 px-2 py-1 text-[10px] font-semibold text-white'
                  : 'rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600'
              }
            >
              {language}
            </span>
          ))}
        </div>
        <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">
          Ask in English or an Indian language.
        </p>
      </div>

      <div className="absolute -right-3 -top-10 hidden items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-xl shadow-brand-950/10 backdrop-blur md:flex lg:-right-6">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-saffron-50 text-saffron-600 ring-1 ring-saffron-200/70">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-[11px] font-bold text-slate-800">Compare up to 3</p>
          <p className="text-[10.5px] text-slate-400">Side-by-side view</p>
        </div>
      </div>
    </div>
  );
}
