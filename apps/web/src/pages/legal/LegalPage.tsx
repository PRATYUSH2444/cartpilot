import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  BUSINESS_DISCLOSURE_FIELDS,
  LEGAL_POLICIES,
  LEGAL_POLICY_ORDER,
  LegalDocSlug,
} from '../../config/legalPolicies';

interface LegalPageProps {
  doc: LegalDocSlug;
}

export const LegalPage: React.FC<LegalPageProps> = ({ doc }) => {
  const policy = LEGAL_POLICIES[doc];

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-landing-final', 'true');
    const prevTitle = document.title;
    document.title = `${policy.title} — CartPilot`;
    return () => {
      document.title = prevTitle;
    };
  }, [policy.title]);

  return (
    <div
      data-landing-final="true"
      className="min-h-dvh bg-lp-bg text-lp-text font-lp-body px-4 py-8 sm:px-6 lg:px-10"
    >
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="flex items-center justify-between border-b border-lp-line pb-4 gap-3 flex-wrap">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-lp-text hover:text-lp-delivery transition-colors min-h-[44px]"
          >
            <span aria-hidden="true">←</span>
            <span>Back to CartPilot</span>
          </Link>

          <nav
            aria-label="Policy documents"
            className="flex items-center gap-4 flex-wrap text-xs sm:text-sm"
          >
            {LEGAL_POLICY_ORDER.map((item) => {
              const active = item.slug === policy.slug;
              return (
                <Link
                  key={item.slug}
                  to={item.route}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[40px] inline-flex items-center transition-colors ${
                    active
                      ? 'font-bold text-lp-delivery underline'
                      : 'text-lp-muted hover:text-lp-text'
                  }`}
                >
                  {item.navLabel}
                </Link>
              );
            })}
          </nav>
        </header>

        <article className="p-6 sm:p-8 rounded-2xl bg-lp-surface border border-lp-line space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-lp-heading text-2xl sm:text-3xl font-bold text-lp-text">
              {policy.title}
            </h1>
            <p className="text-xs text-lp-muted">{policy.effectiveNote}</p>
          </div>

          <div className="space-y-5 text-sm text-lp-muted leading-relaxed">
            {policy.sections.map((sec) => (
              <section key={sec.heading} className="space-y-1.5">
                <h2 className="font-lp-heading text-base font-bold text-lp-text">{sec.heading}</h2>
                <p>{sec.body}</p>
              </section>
            ))}
          </div>

          <aside className="pt-5 border-t border-lp-line space-y-2 text-xs text-lp-muted">
            <p className="font-semibold text-lp-text">Operator &amp; Compliance Details</p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {BUSINESS_DISCLOSURE_FIELDS.map((field) => (
                <div key={field.label}>
                  <dt className="font-medium text-lp-text">{field.label}</dt>
                  <dd>{field.value}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </article>
      </div>
    </div>
  );
};
