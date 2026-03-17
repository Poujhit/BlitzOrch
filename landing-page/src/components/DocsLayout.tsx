import { useParams, Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import indexMd from '../docs/index.md?raw';
import gettingStartedMd from '../docs/getting-started.md?raw';
import featuresMd from '../docs/features.md?raw';
import architectureMd from '../docs/architecture.md?raw';
import chatAndLlmMd from '../docs/chat-and-llm.md?raw';

const docsContent: Record<string, string> = {
  'index': indexMd,
  'getting-started': gettingStartedMd,
  'features': featuresMd,
  'architecture': architectureMd,
  'chat-and-llm': chatAndLlmMd,
};

const navItems = [
  { path: '', label: 'Overview' },
  { path: 'getting-started', label: 'Getting Started' },
  { path: 'features', label: 'Features' },
  { path: 'architecture', label: 'Architecture' },
  { path: 'chat-and-llm', label: 'Chat & LLM' },
];

export const DocsLayout = () => {
  const params = useParams();
  const pageId = params['*'] || 'index';
  const content = docsContent[pageId] || '# Page Not Found\n\nThe requested documentation page does not exist.';

  return (
    <div className="container" style={{ display: 'flex', gap: '3rem', flex: 1, padding: '3rem 2rem', alignItems: 'flex-start' }}>
      <aside style={{ width: '250px', flexShrink: 0, borderRight: 'var(--border-thin)', paddingRight: '2rem', position: 'sticky', top: '2rem' }}>
        <h3 style={{ marginBottom: '1.5rem', color: 'var(--color-warning)' }}>Documentation</h3>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {navItems.map(item => {
            const toPath = item.path ? `/docs/${item.path}` : '/docs';
            const isActive = pageId === (item.path || 'index');
            
            return (
              <Link 
                key={item.path} 
                to={toPath}
                style={{
                  textDecoration: 'none',
                  color: isActive ? 'var(--color-primary)' : 'var(--color-dark)',
                  fontWeight: isActive ? 'bold' : 'normal',
                  fontFamily: 'var(--font-heading)',
                  fontSize: '1.1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  transition: 'color 0.2s'
                }}
              >
                {isActive && <div style={{ width: '8px', height: '8px', backgroundColor: 'var(--color-primary)', borderRadius: '50%' }} />}
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <main style={{ flex: 1, maxWidth: '800px' }} className="markdown-body brutal-box">
        <div style={{ padding: '3rem' }}>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {content}
          </ReactMarkdown>
        </div>
      </main>
    </div>
  );
};
