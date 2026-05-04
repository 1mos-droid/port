import { useState, useEffect } from 'react';
import { motion, useScroll, useSpring } from 'framer-motion';
import type { TargetAndTransition } from 'framer-motion';
import { 
  ExternalLink, 
  Terminal, 
  Zap, 
  BarChart3, 
  ShieldCheck,
  ArrowRight,
  GraduationCap
} from 'lucide-react';

const App = () => {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001
  });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      setMousePos({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  const fadeIn: TargetAndTransition = {
    opacity: 1,
    y: 0,
    transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] } as any
  };

  const initialFade = { opacity: 0, y: 30 };

  return (
    <div className="app">
      <div className="mesh-bg" />
      <motion.div 
        className="cursor-follower" 
        style={{ left: mousePos.x, top: mousePos.y }}
      />
      <motion.div 
        className="custom-cursor" 
        style={{ left: mousePos.x, top: mousePos.y }}
      />
      
      {/* Scroll Progress Bar */}
      <motion.div
        className="scroll-progress"
        style={{
          scaleX,
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: '4px',
          background: 'var(--accent-teal)',
          transformOrigin: '0%',
          zIndex: 1000
        }}
      />

      {/* Navbar */}
      <nav style={{ position: 'fixed', top: 0, width: '100%', zIndex: 100, padding: '24px' }}>
        <motion.div 
          className="glass-container" 
          initial={{ y: -100 }}
          animate={{ y: 0 }}
          style={{ maxWidth: '1400px', margin: '0 auto', padding: '16px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <div style={{ fontWeight: 800, fontSize: '1.4rem', color: 'var(--accent-teal)', letterSpacing: '-0.05em' }}>MOSES<span style={{ color: 'white' }}>.ENGINEERING</span></div>
          <div style={{ display: 'flex', gap: '32px', alignItems: 'center' }}>
            {['About', 'Projects', 'Contact'].map((item) => (
              <a key={item} href={`#${item.toLowerCase()}`} style={{ color: 'var(--text-main)', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 500, opacity: 0.8 }}>{item}</a>
            ))}
            <a href="mailto:isemuk8@gmail.com" className="btn-primary" style={{ padding: '10px 24px', fontSize: '0.85rem' }}>Hire Me</a>
          </div>
        </motion.div>
      </nav>

      {/* Hero Section */}
      <section style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', position: 'relative' }}>
        <motion.div
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] } as any}
          style={{ maxWidth: '900px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
            <span className="badge" style={{ color: 'var(--accent-gold)' }}>
              <GraduationCap size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> University of Ghana
            </span>
            <span className="badge" style={{ color: 'var(--accent-teal)' }}>
              <Zap size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> Full Stack Architect
            </span>
          </div>
          <h1 style={{ fontSize: 'clamp(3rem, 10vw, 6.5rem)', lineHeight: 0.9, marginBottom: '32px' }} className="text-gradient">
            Engineering <br />
            <span style={{ color: 'var(--accent-teal)' }}>High-Performance</span> <br />
            Digital Foundations.
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '1.25rem', maxWidth: '600px', marginBottom: '48px', lineHeight: 1.6 }}>
            Physics student by day, software architect by night. I specialize in enhancing existing platforms into mission-critical, scalable systems.
          </p>
          <div style={{ display: 'flex', gap: '20px' }}>
            <a href="#projects" className="btn-primary">Explore My Work <ArrowRight size={18} /></a>
            <a href="https://github.com/1mos-droid" target="_blank" rel="noopener noreferrer" className="glass-container" style={{ padding: '14px 32px', display: 'flex', alignItems: 'center', gap: '8px', textDecoration: 'none', color: 'var(--text-main)', fontWeight: 600 }}>
              <Terminal size={20} /> View Source
            </a>
          </div>
        </motion.div>

        {/* Floating Stats Widget */}
        <motion.div
          className="glass-container"
          style={{ position: 'absolute', right: '24px', bottom: '100px', padding: '24px', width: '280px' }}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5, duration: 0.8 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>SYSTEM STATUS</span>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 10px #22c55e' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.9rem' }}>Lighthouse Score</span>
              <span style={{ color: 'var(--accent-teal)', fontWeight: 700 }}>100/100</span>
            </div>
            <div style={{ height: '4px', background: 'rgba(255,255,255,0.05)', borderRadius: '2px' }}>
              <motion.div initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 1.5, delay: 1 }} style={{ height: '100%', background: 'var(--accent-teal)', borderRadius: '2px' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.9rem' }}>Load Time</span>
              <span style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>&lt; 400ms</span>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Services/Enhancements Section */}
      <section id="about">
        <motion.div initial={initialFade} whileInView={fadeIn} viewport={{ once: true }}>
          <h2 style={{ fontSize: '3rem', marginBottom: '48px' }}>Web <span style={{ color: 'var(--accent-teal)' }}>Enhancement</span> Expert</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '32px' }}>
            {[
              { icon: <Zap color="var(--accent-teal)" />, title: 'Performance Tuning', desc: 'Optimizing core web vitals and reducing bundle sizes for lightning-fast delivery.' },
              { icon: <ShieldCheck color="var(--accent-teal)" />, title: 'Scalable Architecture', desc: 'Refactoring legacy code into resilient, cloud-native systems that grow with your user base.' },
              { icon: <BarChart3 color="var(--accent-teal)" />, title: 'Data-Driven UX', desc: 'Applying first-principles thinking to user flows, backed by analytical physics rigor.' }
            ].map((service, i) => (
              <motion.div key={i} className="glass-container" style={{ padding: '40px' }} whileHover={{ y: -10, borderColor: 'var(--accent-teal)' }}>
                <div style={{ marginBottom: '24px' }}>{service.icon}</div>
                <h3 style={{ fontSize: '1.5rem', marginBottom: '16px' }}>{service.title}</h3>
                <p style={{ color: 'var(--text-muted)' }}>{service.desc}</p>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* Projects Showcase */}
      <section id="projects">
        <motion.div whileInView={{ transition: { staggerChildren: 0.1 } }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '64px' }}>
            <div>
              <h2 style={{ fontSize: '3.5rem' }}>Portfolio <span style={{ color: 'var(--accent-teal)' }}>Prototyping</span></h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }}>Selected mission-critical projects.</p>
            </div>
            <a href="https://github.com/1mos-droid" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-teal)', textDecoration: 'none', fontWeight: 600 }}>View All Projects <ArrowRight size={18} style={{ verticalAlign: 'middle' }} /></a>
          </div>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '40px' }}>
            {[
              { title: 'Chekki', desc: 'E-commerce platform with complex Django backend and Flutter storefront.', tech: ['Django', 'Flutter', 'PostgreSQL'], color: '#2dd4bf' },
              { title: 'The Gathering Place', desc: 'A global community platform focused on real-time synchronization.', tech: ['Firebase', 'Flutter', 'Cloud Functions'], color: '#fbbf24' }
            ].map((project, i) => (
              <motion.div
                key={i}
                initial={initialFade}
                whileInView={fadeIn}
                viewport={{ once: true }}
                whileHover={{ y: -20 }}
                className="glass-container"
                style={{ padding: '48px', position: 'relative', overflow: 'hidden' }}
              >
                <div style={{ position: 'absolute', top: 0, right: 0, width: '150px', height: '150px', background: `radial-gradient(circle, ${project.color}15 0%, transparent 70%)`, zIndex: 0 }} />
                <div style={{ position: 'relative', zIndex: 1 }}>
                  <h3 style={{ fontSize: '2rem', marginBottom: '16px', color: project.color }}>{project.title}</h3>
                  <p style={{ color: 'var(--text-muted)', marginBottom: '32px', fontSize: '1.1rem' }}>{project.desc}</p>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '40px' }}>
                    {project.tech.map(t => (
                      <span key={t} className="badge">{t}</span>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '24px' }}>
                    <a href="https://github.com/1mos-droid" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-main)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}><Terminal size={18} /> Code</a>
                    <a href="#" style={{ color: 'var(--text-main)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}><ExternalLink size={18} /> Demo</a>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* Contact Call to Action */}
      <section id="contact" style={{ paddingBottom: '200px' }}>
        <motion.div 
          className="glass-container" 
          style={{ padding: '100px 48px', textAlign: 'center', background: 'linear-gradient(135deg, rgba(45, 212, 191, 0.05), rgba(139, 92, 246, 0.05))' }}
          whileInView={{ scale: [0.95, 1], opacity: [0, 1] }}
          viewport={{ once: true }}
        >
          <h2 style={{ fontSize: 'clamp(2rem, 8vw, 4.5rem)', marginBottom: '24px' }}>Ready to <span style={{ color: 'var(--accent-teal)' }}>Enhance</span> Your Web Experience?</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '1.2rem', maxWidth: '700px', margin: '0 auto 48px' }}>
            I am currently taking on new projects and enhancements. Let's build something mission-critical together.
          </p>
          <a href="mailto:isemuk8@gmail.com" className="btn-primary" style={{ padding: '20px 64px', fontSize: '1.2rem' }}>
            Let's Talk <ArrowRight size={24} />
          </a>
        </motion.div>
      </section>

      <footer style={{ padding: '64px', textAlign: 'center', borderTop: '1px solid var(--glass-border)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '40px', marginBottom: '32px' }}>
          <a href="https://github.com/1mos-droid" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>GITHUB</a>
          <a href="#" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>LINKEDIN</a>
          <a href="#" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>TWITTER</a>
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          © 2026 Kumesi Moses Mawulolo • Architecting the Future • Student @ University of Ghana
        </p>
      </footer>
    </div>
  );
};

export default App;
