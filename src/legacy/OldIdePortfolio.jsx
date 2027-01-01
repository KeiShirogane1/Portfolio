/* Archived legacy IDE portfolio entry — preserved for reference only.
   Not imported by src/App.jsx or bundled in the active Shirogane Ramen 3D portfolio. */
import { useEffect, useRef, useState } from 'react'
import '../styles/protractor.css'
import '../styles/sections.css'
import '../styles/motion.css'
import '../styles/share.css'
import '../styles/hero.css'
import '../styles/contribution.css'
import '../styles/flows.css'
import '../styles/ide.css'
import IDEShell from '../components/IDEShell.jsx'
import Hero from '../components/Hero.jsx'
import About from '../components/About.jsx'
import ContributionGraph from '../components/ContributionGraph.jsx'
import Skills from '../components/Skills.jsx'
import Projects from '../components/Projects.jsx'
import SystemFlow from '../components/SystemFlow.jsx'
import Experience from '../components/Experience.jsx'
import Education from '../components/Education.jsx'
import AIExperiments from '../components/AIExperiments.jsx'
import Certifications from '../components/Certifications.jsx'
import Contact from '../components/Contact.jsx'
import BootScreen from '../components/BootScreen.jsx'
import CursorCat from '../components/CursorCat.jsx'
import ErrorBoundary from '../components/ErrorBoundary.jsx'
import { sections } from '../data/sections.js'

export default function OldIdePortfolio() {
  const [ready, setReady] = useState(false)
  const [activeSection, setActiveSection] = useState('home')
  const progressBarRef = useRef(null)

  useEffect(() => {
    if (!ready) return undefined

    const pane = document.querySelector('.ide__viewport')
    const sectionEls = sections
      .map((link) => document.getElementById(link.id))
      .filter(Boolean)

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (visible) setActiveSection(visible.target.id)
      },
      {
        root: pane || null,
        rootMargin: '-30% 0px -45% 0px',
        threshold: [0.05, 0.25, 0.5]
      }
    )

    sectionEls.forEach((section) => observer.observe(section))

    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const currentPane = document.querySelector('.ide__viewport')
        const max = currentPane ? currentPane.scrollHeight - currentPane.clientHeight : 0
        const ratio = max > 0 ? Math.min(1, currentPane.scrollTop / max) : 0
        if (progressBarRef.current) {
          progressBarRef.current.style.transform = `scaleX(${ratio})`
        }
      })
    }
    onScroll()

    if (pane) pane.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      observer.disconnect()
      if (pane) pane.removeEventListener('scroll', onScroll)
      window.removeEventListener('scroll', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [ready])

  if (!ready) {
    return <BootScreen onReady={() => setReady(true)} />
  }

  return (
    <ErrorBoundary>
      <>
        <CursorCat />
        <IDEShell
          activeSection={activeSection}
          progressBar={
            <div className="progress" aria-hidden="true">
              <span ref={progressBarRef} style={{ transform: 'scaleX(0)' }} />
            </div>
          }
        >
          <Hero />
          <About />
          <ContributionGraph />
          <Projects />
          <SystemFlow />
          <Skills />
          <Experience />
          <AIExperiments />
          <Education />
          <Certifications />
          <Contact />
        </IDEShell>
      </>
    </ErrorBoundary>
  )
}
