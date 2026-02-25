import { FaRocket } from 'react-icons/fa';
import { motion } from 'framer-motion';

export const Hero = () => {
  return (
    <section className="section hero-section" style={{ backgroundColor: 'var(--color-bg)', borderBottom: 'var(--border-thick)' }}>
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        className="container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>

        <div
          className="brutal-box"
          style={{
            padding: '1rem 2rem',
            marginBottom: '3rem',
            backgroundColor: 'var(--color-warning)',
            transform: 'rotate(-2deg)'
          }}
        >
          <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 'bold', fontSize: '1.2rem', textTransform: 'uppercase' }}>
            New Release v2.0
          </span>
        </div>

        <h1 style={{ fontSize: 'clamp(4rem, 8vw, 6rem)', lineHeight: '1.1', marginBottom: '2rem', maxWidth: '800px' }}>
          THE ULTRA-FAST LLM <span style={{ backgroundColor: 'var(--color-primary)', padding: '0 0.5rem', display: 'inline-block', transform: 'skewX(-10deg)' }}>ORCHESTRATOR</span>
        </h1>

        <p style={{ fontSize: '1.5rem', maxWidth: '600px', marginBottom: '3rem', fontWeight: '500' }}>
          Build, deploy, and scale complex AI workflows with raw power and zero compromise. Stop fighting your infrastructure.
        </p>

        <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <a href="#features" className="brutal-btn interactive">
            <FaRocket style={{ marginRight: '0.75rem' }} /> Explore Features
          </a>
        </div>
      </motion.div>
    </section>
  );
};
