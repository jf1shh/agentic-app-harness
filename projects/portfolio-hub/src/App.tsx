import React, { useState } from 'react';
import { PROJECTS_DATA, ProjectItem } from './data/projectsData';
import { BREAK_IT } from './data/breakIt';
import { LOOP_STATS } from './data/loopStats.generated';
import { ProjectCard } from './components/ProjectCard';
import { SpecModal } from './components/SpecModal';
import { SkillsGrid } from './components/SkillsGrid';
import { CaseStudySection } from './components/CaseStudySection';
import { useCountUp } from './hooks/useCountUp';
import { Bug, Layers, Github, Mail, Linkedin } from 'lucide-react';

const LINKEDIN_URL = 'https://www.linkedin.com/in/jaredfisher-ai/';

const TOTAL_UNIT_TESTS = PROJECTS_DATA.reduce((sum, p) => sum + p.metrics.unitTests, 0);
const BUGS_BLOCKED = BREAK_IT.bugs.filter((b) => b.outcome === 'caught').length;
const TOTAL_E2E_TESTS = PROJECTS_DATA.reduce((sum, p) => sum + p.metrics.e2eTests, 0);

interface AnimatedStatProps {
  label: string;
  value: number;
  suffix?: string;
  color: string;
  compact?: boolean;
}

const AnimatedStat: React.FC<AnimatedStatProps> = ({ label, value, suffix = '', color, compact = false }) => {
  const animated = useCountUp(value);
  return (
    <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-color)', borderRadius: '2px', padding: compact ? '0.6rem 0.75rem' : '1rem' }}>
      <div style={{ fontSize: compact ? '0.7rem' : '0.8rem', color: 'var(--text-muted)' }}>{label}</div>
      <div className="font-display" style={{ fontSize: compact ? '1.15rem' : '1.5rem', fontWeight: 800, color, letterSpacing: '0.02em' }}>{animated}{suffix}</div>
    </div>
  );
};

export const App: React.FC = () => {
  const [selectedSpecProject, setSelectedSpecProject] = useState<ProjectItem | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('All');

  const categories = ['All', 'Legal', 'Dining', 'Utility', 'Kitchen', 'Family Finance'];

  const filteredProjects = PROJECTS_DATA.filter((p) => {
    if (activeCategory === 'All') return true;
    return p.category === activeCategory;
  });

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '2rem 1.5rem', display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      
      {/* Top Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ background: 'linear-gradient(135deg, #ff2b46 0%, #7a0c1e 100%)', padding: '10px', borderRadius: '2px', display: 'flex', boxShadow: '0 0 16px rgba(255,43,70,0.5)' }}>
            <Layers size={28} color="#ffffff" />
          </div>
          <div>
            <h1 className="font-display" style={{ fontSize: '1.75rem', fontWeight: 800, background: 'linear-gradient(90deg, var(--text-main), var(--accent-primary))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              Agentic App Harness
            </h1>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Spec-Driven Monorepo • Web & Android Demo Portfolio</p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <a
            href="https://github.com/jf1shh/agentic-app-harness"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
            style={{ textDecoration: 'none' }}
          >
            <Github size={18} /> GitHub Repository
          </a>
        </div>
      </header>

      {/* Hero: identity + proof, in one glance — recruiter-scan first, deep dive below */}
      <section id="about-section" aria-labelledby="about-heading" className="glass-panel" style={{ padding: '2rem', marginBottom: '3rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', alignItems: 'center', marginBottom: '1.75rem' }}>
          <div
            aria-hidden="true"
            style={{
              width: '64px',
              height: '64px',
              flexShrink: 0,
              borderRadius: '2px',
              background: 'linear-gradient(135deg, #ff2b46 0%, #7a0c1e 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.5rem',
              fontWeight: 800,
              color: '#ffffff',
              boxShadow: '0 0 16px rgba(255,43,70,0.5)',
            }}
            className="font-display"
          >
            JF
          </div>
          <div style={{ flex: '1 1 480px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', marginBottom: '0.6rem' }}>
              <h2 id="about-heading" className="font-display" style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)' }}>
                Jared Fisher
              </h2>
              <span className="badge badge-amber">AI Enablement & Product</span>
            </div>
            <p style={{ color: 'var(--text-body)', fontSize: '1rem', lineHeight: 1.5, marginBottom: '1rem', maxWidth: '640px' }}>
              17 years at Liberty Mutual, 11 as senior appraiser. Since March 2026, I build with AI coding agents.
              Moving into AI enablement and product; open to APM, AI operations, and claims roles.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              <a
                href={LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ textDecoration: 'none' }}
              >
                <Linkedin size={18} /> Connect on LinkedIn
              </a>
              <a
                href="mailto:xjaredfisher@gmail.com"
                className="btn-secondary"
                style={{ textDecoration: 'none' }}
              >
                <Mail size={18} /> Email Me
              </a>
            </div>
          </div>
        </div>

        <div id="break-it-callout" style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'space-between', paddingTop: '1.5rem', marginBottom: '1.5rem', borderTop: '1px solid var(--border-color)' }}>
          <p style={{ color: 'var(--text-body)', flex: '1 1 320px' }}>
            We put {BREAK_IT.bugs.length} known bugs back into this code on purpose. The checks blocked {BUGS_BLOCKED}.
          </p>
          <a href={`${import.meta.env.BASE_URL}break-it/`} className="btn-secondary" style={{ textDecoration: 'none' }}>
            <Bug size={18} /> Try to break it
          </a>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))', gap: '0.75rem', paddingTop: '1.5rem', borderTop: '1px solid var(--border-color)' }}>
          <AnimatedStat label="Live Apps" value={PROJECTS_DATA.length} suffix=" Apps" color="#ff2b46" compact />
          <AnimatedStat label="Recorded test snapshot" value={TOTAL_UNIT_TESTS + TOTAL_E2E_TESTS} suffix=" Tests" color="#4dfff0" compact />
          <div style={{ alignSelf: 'center', fontSize: '0.9rem' }}>Automated WCAG AA checks<br /><small>Not an accessibility certification</small></div>
          <AnimatedStat label="CI Guardrails" value={LOOP_STATS.guardrailCount} suffix=" Rules" color="var(--text-main)" compact />
          <AnimatedStat label="Learned Lessons" value={LOOP_STATS.lessonCount} suffix=" Lessons" color="var(--text-main)" compact />
        </div>
      </section>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '1.5rem' }}>
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className="font-display"
            style={{
              padding: '6px 16px',
              borderRadius: '2px',
              border: '1px solid',
              borderColor: activeCategory === cat ? '#ff2b46' : 'rgba(255,255,255,0.1)',
              background: activeCategory === cat ? 'linear-gradient(135deg, #ff2b46, #7a0c1e)' : 'rgba(255,255,255,0.04)',
              color: activeCategory === cat ? '#ffffff' : 'var(--text-muted)',
              fontWeight: 700,
              cursor: 'pointer',
              fontSize: '0.75rem',
              boxShadow: activeCategory === cat ? '0 0 12px rgba(255,43,70,0.45)' : 'none',
            }}
            id={`filter-cat-${cat.toLowerCase()}`}
          >
            {cat} Apps
          </button>
        ))}
      </div>

      {/* Project Cards Grid */}
      <div className="project-grid" style={{ marginBottom: '3rem' }}>
        {filteredProjects.map((proj) => (
          <ProjectCard
            key={proj.id}
            project={proj}
            onOpenSpec={setSelectedSpecProject}
          />
        ))}
      </div>

      <SkillsGrid />

      {/* The Agentic Loop, By the Numbers */}
      <section id="loop-dashboard-section" aria-labelledby="loop-dashboard-heading" style={{ marginBottom: '3rem' }}>
        <h2 id="loop-dashboard-heading" className="font-display" style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
          The Agentic Loop, By the Numbers
        </h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1.5rem', maxWidth: '760px' }}>
          Read straight from <code>.agents/AGENTS.md</code> and <code>scripts/harness-status.mjs</code> — a test fails the build if these drift from source.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: '1rem' }}>
          <AnimatedStat label="Guardrails Enforced in CI" value={LOOP_STATS.guardrailCount} suffix=" Guardrails" color="var(--text-main)" />
          <AnimatedStat label="Documented Learned Lessons" value={LOOP_STATS.lessonCount} suffix=" Lessons" color="var(--text-main)" />
          <AnimatedStat label="Apps Under the Same Gate" value={LOOP_STATS.appCount} suffix=" Apps" color="#4dfff0" />
        </div>
      </section>

      <CaseStudySection />

      {/* Footer */}
      <footer style={{ marginTop: 'auto', borderTop: '1px solid var(--border-color)', paddingTop: '1.5rem', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-dim)' }}>
        <div style={{ fontWeight: 700, color: 'var(--text-body)', marginBottom: '0.5rem' }}>
          Jared Fisher — AI Enablement & Product
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '1.25rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
          <a href="https://github.com/jf1shh" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}>
            <Github size={16} /> github.com/jf1shh
          </a>
          <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}>
            <Linkedin size={16} /> LinkedIn
          </a>
          <a href="mailto:xjaredfisher@gmail.com" style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}>
            <Mail size={16} /> xjaredfisher@gmail.com
          </a>
        </div>
        Agentic App Harness • Built with React, Vite, TypeScript, Vitest, Playwright & Capacitor • Prepared for Google Play Store Submission
      </footer>

      {/* Modals */}
      <SpecModal
        project={selectedSpecProject}
        onClose={() => setSelectedSpecProject(null)}
      />
    </div>
  );
};
