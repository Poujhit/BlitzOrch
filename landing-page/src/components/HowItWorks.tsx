import { motion } from 'framer-motion';

export const HowItWorks = () => {
  return (
    <section id="how-it-works" className="section" style={{ backgroundColor: 'var(--color-warning)', borderBottom: 'var(--border-thick)' }}>
      <div className="container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>

        <motion.h2
          initial={{ opacity: 0, y: 50 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          style={{
            fontSize: 'clamp(2.5rem, 5vw, 4rem)',
            textAlign: 'center',
            marginBottom: '4rem',
          }}>
          <span className="brutal-box" style={{
            padding: '1rem 3rem',
            backgroundColor: 'var(--color-bg)',
            transform: 'rotate(-2deg)',
            display: 'inline-block'
          }}>
            HOW IT WORKS
          </span>
        </motion.h2>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3rem', width: '100%', alignItems: 'center', justifyContent: 'center' }}>

          <motion.div
            initial={{ opacity: 0, x: -50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="brutal-box"
            style={{ flex: '1 1 400px', backgroundColor: 'var(--color-dark)', color: 'var(--color-light)', padding: '2rem' }}
          >
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: 'var(--color-primary)' }}></div>
              <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: 'var(--color-warning)' }}></div>
              <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: 'var(--color-secondary)' }}></div>
            </div>
            <pre style={{ margin: 0, fontFamily: 'monospace', fontSize: '0.9rem', overflowX: 'auto' }}>
              <code>
                {`{
  "name": "Research Agent",
  "nodes": [
    {
      "id": "1",
      "type": "llm",
      "params": {
        "model": "gpt-4o",
        "prompt": "Analyze market trends."
      }
    },
    {
      "id": "2",
      "type": "tool",
      "params": {
        "action": "search_web",
        "query": "{{node.1.output}}"
      }
    }
  ],
  "edges": [
    { "source": "1", "target": "2" }
  ]
}`}
              </code>
            </pre>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.4 }}
            style={{ flex: '1 1 400px', padding: '1rem' }}
          >
            <h3 style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>Define, Run, Inspect.</h3>
            <p style={{ fontSize: '1.25rem', fontWeight: '500' }}>
              Building applications shouldn't mean wrestling with opaque agent frameworks. BlitzOrch gives you absolute control.
              <br /><br />
              Define your workflow visually, pass in run context, watch the real-time execution via SSE, and inspect the node-level history whenever you need to debug.
            </p>
          </motion.div>

        </div>
      </div>
    </section>
  );
};
