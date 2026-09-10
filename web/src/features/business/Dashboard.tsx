import type { BusinessContext } from '../../lib/businessApi';

type ReadyContext = Extract<
  BusinessContext,
  { onboarding_required: false }
>;

export default function Dashboard({ context }: { context: ReadyContext }) {
  return (
    <section className="dashboard">
      <div className="welcome-banner">
        <p className="eyebrow">THE NERVE</p>
        <h1>Good day, {context.user.first_name}.</h1>
        <p>Your workspace for {context.business.business_name}.</p>
      </div>

      <div className="dashboard-grid">
        <article className="info-card">
          <p className="eyebrow">BUSINESS</p>
          <h2>{context.business.business_name}</h2>
          <p className="muted">Your business workspace is ready.</p>
        </article>

        <article className="info-card">
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h2>
            {context.user.first_name} {context.user.last_name}
          </h2>
          <p className="muted">{context.user.email}</p>
          <span className="badge">
            {context.roles.join(', ') || 'No role assigned'}
          </span>
        </article>
      </div>
    </section>
  );
}