import { FaBook, FaRocket } from 'react-icons/fa';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';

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

        <h1 style={{ fontSize: 'clamp(3rem, 7vw, 5.5rem)', lineHeight: '1.1', marginBottom: '2rem', maxWidth: '1000px' }}>
          WORKFLOW <span style={{ backgroundColor: 'var(--color-primary)', padding: '0 0.5rem', display: 'inline-block', transform: 'skewX(-10deg)' }}>ORCHESTRATION</span> PLATFORM
        </h1>

        <p style={{ fontSize: '1.5rem', maxWidth: '700px', marginBottom: '3rem', fontWeight: '500' }}>
          Build, deploy, and scale complex agentic execution pipelines for Python and APIs with raw power and zero compromise. Stop fighting your infrastructure.
        </p>

        <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <Link to="/docs" className="brutal-btn interactive">
            <FaBook style={{ marginRight: '0.75rem' }} /> Read Docs
          </Link>
          <a href="#features" className="brutal-btn interactive secondary">
            <FaRocket style={{ marginRight: '0.75rem' }} /> Explore Features
          </a>
        </div>
      </motion.div>
    </section>
  );
};
