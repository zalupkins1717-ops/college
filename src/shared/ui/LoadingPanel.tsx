interface Props { label: string; variant?: 'workspace' | 'history' | 'reference' }

export default function LoadingPanel({ label, variant = 'workspace' }: Props) {
  return <section className={'loading-panel loading-' + variant} role="status" aria-busy="true">
    <span className="sr-only">{label}</span>
    <div aria-hidden="true">
      {variant !== 'history' && <><i className="skeleton-line skeleton-heading" /><i className="skeleton-line skeleton-subtitle" /></>}
      <div className="skeleton-layout">
        <div className="skeleton-card"><i className="skeleton-line" /><i className="skeleton-block" /><i className="skeleton-line" /></div>
        <div className="skeleton-card"><i className="skeleton-line" /><i className="skeleton-line" /><i className="skeleton-line" /></div>
      </div>
    </div>
  </section>;
}
