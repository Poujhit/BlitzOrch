import { motion } from 'framer-motion';

const integrations = [
  "Local LLMs (Ollama)",
  "OpenAI GPT-4",
  "Anthropic Claude",
  "Google Gemini",
  "Kubernetes",
  "Docker",
  "NATS JetStream",
  "PostgreSQL",
  "Redis"
];

export const Integrations = () => {
  return (
    <section id="integrations" className="section" style={{ backgroundColor: 'var(--color-bg)', borderBottom: 'var(--border-thick)', overflow: 'hidden' }}>

      <motion.h2
        initial={{ opacity: 0, scale: 0.9 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.4 }}
        style={{ textAlign: 'center', marginBottom: '3rem' }}>
        PLUGS INTO EVERYTHING
      </motion.h2>

      <div style={{ position: 'relative', width: '100vw', left: '50%', transform: 'translateX(-50%)', display: 'flex', overflow: 'hidden', padding: '1rem 0' }}>
        <motion.div
          animate={{ x: ["0%", "-50%"] }}
          transition={{ ease: "linear", duration: 20, repeat: Infinity }}
          style={{ display: 'flex', gap: '2rem', whiteSpace: 'nowrap' }}
        >
          {/* Duplicate the array to create a seamless scrolling loop */}
          {[...integrations, ...integrations].map((item, index) => (
            <div
              key={index}
              className="brutal-box"
              style={{
                padding: '1rem 2rem',
                fontSize: '1.5rem',
                fontWeight: 'bold',
                backgroundColor: index % 3 === 0 ? 'var(--color-primary)' : index % 3 === 1 ? 'var(--color-secondary)' : 'var(--color-light)',
                border: 'var(--border-thick)',
                transform: `rotate(${index % 2 === 0 ? '2deg' : '-2deg'})`
              }}
            >
              {item}
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
};
