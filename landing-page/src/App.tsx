import { Hero } from './components/Hero';
import { Features } from './components/Features';

function App() {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Navigation could go here */}
      <nav style={{ padding: '1.5rem 0', borderBottom: 'var(--border-thick)', backgroundColor: 'var(--color-light)' }}>
        <div className="container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: '2rem', fontWeight: '900', fontFamily: 'var(--font-heading)', letterSpacing: '-0.05em' }}>
            BLITZ<span style={{ color: 'var(--color-primary)' }}>ORCH</span>
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <a href="#features" style={{ textDecoration: 'none', color: 'var(--color-dark)', fontWeight: 'bold', fontFamily: 'var(--font-heading)', textTransform: 'uppercase' }}>Features</a>
            <a href="#docs" style={{ textDecoration: 'none', color: 'var(--color-dark)', fontWeight: 'bold', fontFamily: 'var(--font-heading)', textTransform: 'uppercase' }}>Docs</a>
          </div>
        </div>
      </nav>

      <Hero />
      <Features />
    </main>
  );
}

export default App;
