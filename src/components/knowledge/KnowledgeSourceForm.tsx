import type { FormEvent } from 'react';
import { Check, Info, Loader2, X } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { Input, Textarea } from '../ui/Field';
import type { SourceDetailsErrors, SourceDetailsValues } from '../../lib/knowledge';

interface KnowledgeSourceFormProps {
  values: SourceDetailsValues;
  errors: SourceDetailsErrors;
  mode: 'create' | 'edit';
  busy: boolean;
  onChange: (values: SourceDetailsValues) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export function KnowledgeSourceForm({
  values,
  errors,
  mode,
  busy,
  onChange,
  onSubmit,
  onCancel,
}: KnowledgeSourceFormProps) {
  const hasErrors = Object.keys(errors).length > 0;
  const editing = mode === 'edit';

  function setField<K extends keyof SourceDetailsValues>(
    key: K,
    value: SourceDetailsValues[K],
  ) {
    onChange({ ...values, [key]: value });
  }

  return (
    <Card className="scroll-mt-24 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            {editing ? 'Edit source details' : 'Add a draft source'}
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            {editing
              ? 'Changes are saved to Supabase through kb-admin. Status changes use the Approve and Pause actions on the source.'
              : 'New sources start as drafts in Supabase. They do not approve content or start a crawl.'}
          </p>
        </div>
        <Badge tone="brand">Stored in Supabase</Badge>
      </div>

      <form onSubmit={onSubmit} noValidate className="space-y-6 p-5 sm:p-6">
        {hasErrors ? (
          <Notice tone="danger" title="This source was not saved">
            Fix the fields marked below. No request was sent to the kb-admin function.
          </Notice>
        ) : null}

        <section aria-labelledby="kb-source-details-heading" className="space-y-4">
          <div>
            <h3 id="kb-source-details-heading" className="font-display text-sm font-bold text-slate-900">
              Source details
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              The source holds attribution and review details. Approved public paths are added in the source details
              view.
            </p>
          </div>

          <Input
            id="kb-source-name"
            label="Source name"
            value={values.name}
            onChange={(event) => setField('name', event.target.value)}
            placeholder="e.g. BIS consumer guidance"
            error={errors.name}
            hint="A short label for administrators. Use 2 to 80 characters."
            autoComplete="off"
            disabled={busy}
          />

          <Textarea
            id="kb-source-review-note"
            label="Review note"
            value={values.reviewNote}
            onChange={(event) => setField('reviewNote', event.target.value)}
            placeholder="Internal review note for administrators…"
            error={errors.reviewNote}
            hint="Internal note only. It is not permission evidence and cannot replace a permission reference."
            rows={3}
            disabled={busy}
          />
        </section>

        <section aria-labelledby="kb-source-attribution-heading" className="space-y-4 border-t border-slate-100 pt-5">
          <div>
            <h3 id="kb-source-attribution-heading" className="font-display text-sm font-bold text-slate-900">
              Attribution and terms
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              An approved or paused source must have an attribution name of at least 2 characters, attribution text of
              at least 10 characters, and an https terms URL. This records a content decision. It does not grant a
              legal right to reuse material.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="kb-source-attribution-name"
              label="Attribution name"
              value={values.attributionName}
              onChange={(event) => setField('attributionName', event.target.value)}
              placeholder="Bureau of Indian Standards"
              error={errors.attributionName}
              hint="The name that answers and citations must credit. Up to 120 characters."
              autoComplete="off"
              disabled={busy}
            />
            <Input
              id="kb-source-terms"
              label="Terms or copyright page URL"
              type="url"
              inputMode="url"
              value={values.termsUrl}
              onChange={(event) => setField('termsUrl', event.target.value)}
              placeholder="https://www.bis.gov.in/copyright-policy"
              error={errors.termsUrl}
              hint="The official https terms or copyright page used for this decision."
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
            />
          </div>

          <Textarea
            id="kb-source-attribution-text"
            label="Attribution text"
            value={values.attributionText}
            onChange={(event) => setField('attributionText', event.target.value)}
            placeholder="Exact credit line that answers and citations must show…"
            error={errors.attributionText}
            hint="Required before approval. Keep the source name, accuracy, and context clear. Up to 500 characters."
            rows={2}
            disabled={busy}
          />

          <Notice tone="sample" icon={Info} title="Do not add restricted standards documents">
            Indian Standards and third-party copyrighted material need permission from the rights holder. Do not rely
            on free download access as permission to reproduce. Login-gated and paid content is never allowed. PDF
            collection stays disabled.
          </Notice>
        </section>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-slate-500">
            {editing
              ? 'Saving updates this record in Supabase. If another admin changed it first, you will be asked to reload.'
              : 'Saving creates a draft source record in Supabase. No crawl starts.'}
          </p>
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <Button variant="secondary" size="md" onClick={onCancel} disabled={busy}>
              <X className="h-4 w-4" aria-hidden="true" /> Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={busy}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="h-4 w-4" aria-hidden="true" />
              )}
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Create draft source'}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
