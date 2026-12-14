import {
  ArrowUp,
  ArrowUpRight,
  CircleHelp,
  Compass,
  Feather,
  Globe2,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react'
import { Dialog } from './common'
import './navigation.css'

const repo = 'https://github.com/BeigiDev/orbilark'
type Links = {
  help: () => void
  sources: () => void
  presets: () => void
}

export function SiteMenu({ close, help, presets, sources }: Links & { close: () => void }) {
  return (
    <Dialog title="Explore Orbilark" kind="popup" close={close}>
      <div className="scroll site-menu">
        <a href="/about/" target="_blank" rel="noreferrer" className="site-story">
          <Feather size={22} /> About Orbilark <ArrowUpRight size={18} />
        </a>
        <button onClick={help}>
          <CircleHelp size={19} />
          Search tips &amp; browser data <kbd>?</kbd>
        </button>
        <button onClick={presets}>
          <SearchCheck size={19} />
          Saved searches
        </button>
        <button onClick={sources}>
          <Globe2 size={19} />
          Browse sources
        </button>
        <a href="/about/#guide" target="_blank" rel="noreferrer">
          <Compass size={19} />
          How it works <ArrowUpRight size={16} />
        </a>
        <a href="/about/#privacy" target="_blank" rel="noreferrer">
          <ShieldCheck size={19} />
          Privacy &amp; data <ArrowUpRight size={16} />
        </a>
      </div>
    </Dialog>
  )
}

export function SiteFooter({
  help,
  sources,
  presets,
  home,
  freelance,
}: Links & { home: () => void; freelance: () => void }) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-columns">
          <div>
            <a className="brand" href="/about/" target="_blank" rel="noreferrer">
              <img src="/orbilark.svg" alt="" width="34" height="34" />
              Orbilark
            </a>
            <p>International jobs and freelance projects, together in one search workspace.</p>
          </div>
          <div>
            <h3>Explore</h3>
            <button onClick={home}>Find jobs</button>
            <button onClick={freelance}>Freelance projects</button>
            <button onClick={sources}>Browse sources</button>
          </div>
          <div>
            <h3>Resources</h3>
            <button onClick={help}>Search tips</button>
            <button onClick={presets}>Saved searches</button>
            <a href="/about/#faq" target="_blank" rel="noreferrer">
              Frequently asked questions
            </a>
          </div>
          <div>
            <h3>Orbilark</h3>
            <a href="/about/" target="_blank" rel="noreferrer">
              About Orbilark
            </a>
            <a href="/about/#privacy" target="_blank" rel="noreferrer">
              Privacy &amp; data
            </a>
            <a href={repo} target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
        <div className="footer-base">
          <span>© {new Date().getFullYear()} Orbilark</span>
          <button onClick={() => window.scrollTo(0, 0)}>
            Back to top <ArrowUp size={15} />
          </button>
        </div>
      </div>
    </footer>
  )
}
