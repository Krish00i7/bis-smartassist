import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  ClipboardCheck,
  ExternalLink,
  FlaskConical,
  Gem,
  Info,
  LibraryBig,
  MessageSquareWarning,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { BIS_SERVICES, getBisService, type BisServiceId } from '../data/bisServices';
import { OFFICIAL_BIS_URL } from '../data/notices';
import { cn } from '../lib/cn';

const SERVICE_ICONS: Record<BisServiceId, LucideIcon> = {
  'product-certification': BadgeCheck,
  crs: ClipboardCheck,
  hallmarking: Gem,
  'standards-discovery': LibraryBig,
  'testing-laboratory-services': FlaskConical,
  'consumer-complaints': MessageSquareWarning,
};

export function ServicesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const service = getBisService(searchParams.get('service'));
  const Icon = SERVICE_ICONS[service.id];

  function selectService(id: BisServiceId) {
    setSearchParams({ service: id });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Guidance"
        title="BIS Services"
        description="Explore the purpose of official BIS services, open verified official portal links, and move to the right BIS SmartAssist tool for education and preparation."
        actions={
          <a
            href={OFFICIAL_BIS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses('secondary', 'md')}
          >
            Official BIS website <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        }
      />

      <Notice tone="info" icon={Info} title="Official services are external; BIS SmartAssist is an educational workspace">
        BIS SmartAssist does not submit applications, collect payments, verify licences, or file complaints. Official
        links below open BIS or BIS-named portals. BIS SmartAssist actions open tools inside this app.
      </Notice>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[300px_minmax(0,1fr)] xl:items-start">
        <Card className="hidden p-2 xl:block">
          <p className="px-3 pb-2 pt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
            Service directory
          </p>
          <ul className="space-y-1">
            {BIS_SERVICES.map((item) => {
              const active = item.id === service.id;
              const ItemIcon = SERVICE_ICONS[item.id];
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => selectService(item.id)}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                      active
                        ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
                        active
                          ? 'bg-white text-brand-600 ring-brand-100'
                          : 'bg-slate-50 text-slate-400 ring-slate-200/70',
                      )}
                    >
                      <ItemIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug">{item.shortName}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="min-w-0 xl:hidden">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Services</p>
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {BIS_SERVICES.map((item) => {
              const active = item.id === service.id;
              const ItemIcon = SERVICE_ICONS[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectService(item.id)}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                    active
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600',
                  )}
                >
                  <ItemIcon className="h-3.5 w-3.5" aria-hidden="true" /> {item.shortName}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 bg-gradient-to-br from-white via-white to-brand-50/40 p-5 sm:p-6">
              <div className="flex flex-wrap items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm shadow-brand-600/25">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">
                    Official BIS service
                  </p>
                  <h2 className="mt-1 font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                    {service.name}
                  </h2>
                  <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">{service.purpose}</p>
                </div>
                <Badge tone="brand">Directory entry</Badge>
              </div>
            </div>

            <div className="space-y-6 p-5 sm:p-6">
              <section>
                <h3 className="font-display text-base font-bold text-slate-900">General explanation</h3>
                <div className="mt-2 space-y-2.5">
                  {service.explanation.map((paragraph) => (
                    <p key={paragraph} className="text-sm leading-relaxed text-slate-600">
                      {paragraph}
                    </p>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="font-display text-base font-bold text-slate-900">Check on the official page</h3>
                <ul className="mt-2.5 space-y-2">
                  {service.confirmOnOfficialPage.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-600">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-saffron-400" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="border-t border-slate-100 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                      <ExternalLink className="h-4 w-4 text-brand-600" aria-hidden="true" /> Official portals
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      External links. BIS SmartAssist does not control these pages or process submissions.
                    </p>
                  </div>
                  <Badge tone="success">External</Badge>
                </div>
                <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {service.links.map((link) => (
                    <li key={link.url}>
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-full items-start gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-3.5 transition hover:border-emerald-300 hover:bg-emerald-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                      >
                        <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-slate-800">{link.label}</span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{link.note}</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="border-t border-slate-100 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                      <Sparkles className="h-4 w-4 text-brand-600" aria-hidden="true" /> BIS SmartAssist actions
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      These open educational tools in this app. They do not send an official application.
                    </p>
                  </div>
                  <Badge tone="brand">BIS SmartAssist tool</Badge>
                </div>
                <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {service.actions.map((action) => (
                    <li key={action.to}>
                      <Link
                        to={action.to}
                        className="group flex h-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-brand-200 hover:bg-brand-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-bold text-slate-800 group-hover:text-brand-700">
                            {action.label}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">
                            {action.description}
                          </span>
                        </span>
                        <ArrowRight
                          className="mt-0.5 h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card className="p-5">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-brand-600" aria-hidden="true" /> External and internal actions
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                Official portals handle applications, fees, licences, registrations, tests, and complaints. BIS SmartAssist
                helps you read the original guides, search the limited catalogue, prepare questions, and save your
                own notes. Always confirm current rules and contact details on the official BIS website.
              </p>
            </Card>

            <Card className="p-5">
              <h2 className="font-display text-base font-bold text-slate-900">Only verified services listed</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                This directory lists services covered by the original guides and official links named there. Other
                BIS activities are not listed without a reliable official reference.
              </p>
              <a
                href={OFFICIAL_BIS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses('secondary', 'sm', 'mt-4')}
              >
                Official BIS website <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
