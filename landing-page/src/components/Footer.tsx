export const Footer = () => {
  return (
    <footer style={{
      backgroundColor: 'var(--color-dark)',
      color: 'var(--color-light)',
      padding: '4rem 0 2rem 0',
      borderTop: 'var(--border-thick)'
    }}>
      <div className="container" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>

        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '2rem' }}>

          <div style={{ flex: '1 1 300px' }}>
            <div style={{ fontSize: '2.5rem', fontWeight: '900', fontFamily: 'var(--font-heading)', letterSpacing: '-0.05em', marginBottom: '1rem' }}>
              BLITZ<span style={{ color: 'var(--color-primary)' }}>ORCH</span>
            </div>
            <p style={{ fontSize: '1.1rem', maxWidth: '400px', opacity: 0.8 }}>
              The ultra-fast, completely pluggable LLM orchestration engine built for serious production workloads.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '4rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <h4 style={{ color: 'var(--color-warning)', marginBottom: '0.5rem' }}>Resources</h4>
              <a href="#docs" style={{ color: 'var(--color-light)', textDecoration: 'none', opacity: 0.8 }}>Documentation</a>
              <a href="#api" style={{ color: 'var(--color-light)', textDecoration: 'none', opacity: 0.8 }}>API Reference</a>
              <a href="#examples" style={{ color: 'var(--color-light)', textDecoration: 'none', opacity: 0.8 }}>Examples</a>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <h4 style={{ color: 'var(--color-warning)', marginBottom: '0.5rem' }}>Community</h4>
              <a href="https://github.com/poujhit/BlitzOrch" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-light)', textDecoration: 'none', opacity: 0.8 }}>GitHub</a>
              <a href="#discord" style={{ color: 'var(--color-light)', textDecoration: 'none', opacity: 0.8 }}>Discord</a>
              <a href="#twitter" style={{ color: 'var(--color-light)', textDecoration: 'none', opacity: 0.8 }}>Twitter</a>
            </div>
          </div>

        </div>

        <div style={{
          marginTop: '2rem',
          paddingTop: '2rem',
          borderTop: '1px solid rgba(255,255,255,0.1)',
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          fontSize: '0.9rem',
          opacity: 0.6
        }}>
          <span>&copy; {new Date().getFullYear()} BlitzOrch. All rights reserved.</span>
          <span>Designed with Neobrutalism in mind.</span>
        </div>

      </div>
    </footer>
  );
};
