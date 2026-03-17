import { FaServer, FaProjectDiagram, FaPlug, FaTachometerAlt } from 'react-icons/fa';

const featuresData = [
  {
    icon: <FaProjectDiagram size={40} />,
    title: 'Visual Workflow Canvas',
    description: 'Design and execute complex pipelines visually. DAG-based execution with zero friction.',
    color: 'var(--color-primary)'
  },
  {
    icon: <FaPlug size={40} />,
    title: 'Built-in Node Types',
    description: 'Native support for Python scripts, HTTP requests, Transforms, Conditions, and Delays out of the box.',
    color: 'var(--color-secondary)'
  },
  {
    icon: <FaTachometerAlt size={40} />,
    title: 'Real-Time SSE Streaming',
    description: 'Watch your workflows execute live. Built-in streaming for run tracking and state inspection.',
    color: 'var(--color-accent)'
  },
  {
    icon: <FaServer size={40} />,
    title: 'Worker Dependency Sync',
    description: 'Automated dependency management across your distributed nodes. No more missed requirements.',
    color: 'var(--color-warning)'
  }
];

export const Features = () => {
  return (
    <section id="features" className="section" style={{ backgroundColor: 'var(--color-light)', borderBottom: 'var(--border-thick)' }}>
      <div className="container">

        <h2 style={{
          fontSize: 'clamp(2.5rem, 5vw, 4rem)',
          textAlign: 'center',
          marginBottom: '4rem',
          position: 'relative',
          display: 'inline-block',
          left: '50%',
          transform: 'translateX(-50%)'
        }}>
          <span className="brutal-box" style={{
            padding: '1rem 3rem',
            backgroundColor: 'var(--color-bg)',
            transform: 'rotate(2deg)',
            display: 'inline-block'
          }}>
            WHY BLITZORCH?
          </span>
        </h2>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '2rem'
        }}>
          {featuresData.map((feature, index) => (
            <div
              key={index}
              className="brutal-box interactive"
              style={{
                padding: '2rem',
                backgroundColor: feature.color,
                color: 'var(--color-dark)',
                display: 'flex',
                flexDirection: 'column',
                gap: '1.5rem',
                transform: `rotate(${index % 2 === 0 ? '-1deg' : '1deg'})`
              }}
            >
              <div style={{
                backgroundColor: 'var(--color-light)',
                width: '80px',
                height: '80px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: 'var(--border-thick)',
                borderRadius: '50%',
                boxShadow: 'var(--brutal-shadow)'
              }}>
                {feature.icon}
              </div>
              <h3 style={{ fontSize: '1.5rem', margin: 0 }}>{feature.title}</h3>
              <p style={{ margin: 0, fontWeight: '500' }}>{feature.description}</p>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
};
