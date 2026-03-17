import { Hero } from '../components/Hero';
import { Features } from '../components/Features';
import { HowItWorks } from '../components/HowItWorks';
import { Integrations } from '../components/Integrations';
import { Footer } from '../components/Footer';

export const Home = () => {
  return (
    <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <Hero />
      <Features />
      <HowItWorks />
      <Integrations />
      <Footer />
    </main>
  );
};
