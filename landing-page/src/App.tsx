import { Routes, Route, Link } from 'react-router-dom';
import { Home } from './pages/Home';
import { DocsLayout } from './components/DocsLayout';

function App() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <nav style={{ padding: '1.5rem 0', borderBottom: 'var(--border-thick)', backgroundColor: 'var(--color-light)' }}>
        <div className="container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link to="/" style={{ textDecoration: 'none', color: 'var(--color-dark)', fontSize: '2rem', fontWeight: '900', fontFamily: 'var(--font-heading)', letterSpacing: '-0.05em' }}>
            BLITZ<span style={{ color: 'var(--color-primary)' }}>ORCH</span>
          </Link>
          <div style={{ display: 'flex', gap: '1.5rem' }}>
            <a href="/#features" style={{ textDecoration: 'none', color: 'var(--color-dark)', fontWeight: 'bold', fontFamily: 'var(--font-heading)', textTransform: 'uppercase' }}>Features</a>
            <Link to="/docs" style={{ textDecoration: 'none', color: 'var(--color-dark)', fontWeight: 'bold', fontFamily: 'var(--font-heading)', textTransform: 'uppercase' }}>Docs</Link>
          </div>
        </div>
      </nav>

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/docs/*" element={<DocsLayout />} />
      </Routes>
    </div>
  );
}

export default App;
