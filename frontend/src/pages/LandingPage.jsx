import { Link } from 'react-router-dom';
import {
  ArrowRight,
  FileText,
  Search,
  ShieldCheck,
  BookOpen,
  Sparkles,
  Highlighter,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { useAuth } from '../contexts/AuthContext';

const FEATURES = [
  {
    icon: FileText,
    title: 'Instant PDF Indexing',
    description: 'Drop any text PDF and index every page with exact page-number tracking.',
  },
  {
    icon: Search,
    title: 'Semantic Vector Search',
    description: 'Matches meaning and context across your files using Sentence Transformers and FAISS.',
  },
  {
    icon: Highlighter,
    title: 'In-PDF Highlighting',
    description: 'Click any citation to jump straight to the page and highlight the exact source text.',
  },
  {
    icon: ShieldCheck,
    title: 'Private Workspace',
    description: 'Firebase authentication keeps your uploaded PDFs and chat history strictly yours.',
  },
];

const WORKFLOW_STEPS = [
  { step: '01', title: 'Upload PDF', description: 'Drop a textbook, paper, or report.' },
  { step: '02', title: 'Ask Anything', description: 'Chat naturally alongside your document.' },
  { step: '03', title: 'See It Highlighted', description: 'Verify answers directly on the cited page.' },
];

const TECH_STACK = [
  'React & Vite',
  'Tailwind CSS',
  'FastAPI',
  'LangChain',
  'Groq LLM',
  'Sentence Transformers',
  'FAISS',
  'PyPDF & Firebase',
];

export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F5F5F7]">
      {/* Navigation Bar */}
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 sm:px-6 py-5">
        <BrandLogo to="/" />
        <nav className="hidden md:flex items-center gap-7 text-sm text-[#969BAA]">
          <a href="#features" className="hover:text-[#F5F5F7] transition-colors">
            Features
          </a>
          <a href="#how-it-works" className="hover:text-[#F5F5F7] transition-colors">
            How It Works
          </a>
          <a href="#tech-stack" className="hover:text-[#F5F5F7] transition-colors">
            Tech Stack
          </a>
        </nav>
        <div className="flex items-center gap-3">
          {user ? (
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C6CFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors"
            >
              Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="px-3 py-2 text-sm text-[#969BAA] hover:text-[#F5F5F7] transition-colors"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C6CFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          )}
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-5xl px-4 sm:px-6 pt-14 pb-20">
        <div className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#171B25] px-3.5 py-1.5 text-xs font-medium text-[#A398FF]">
            <Sparkles className="h-3.5 w-3.5 text-[#37C9B5]" />
            Chat with your PDFs. Verify every answer.
          </div>

          <h1 className="mt-6 text-4xl sm:text-5xl font-bold tracking-tight text-[#F5F5F7] leading-[1.12]">
            Your Documents. Your Knowledge. One AI Assistant.
          </h1>

          <p className="mt-5 text-base text-[#969BAA] leading-relaxed">
            Upload any PDF and ask questions in plain English. Get fast, accurate answers grounded
            in your files — with the exact passage highlighted right on the page.
          </p>

          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to={user ? '/dashboard' : '/signup'}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#7C6CFF] px-6 py-3 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors"
            >
              Get Started Free
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex w-full sm:w-auto items-center justify-center rounded-lg bg-[#171B25] px-6 py-3 text-sm text-[#F5F5F7] hover:bg-[#1D2230] transition-colors"
            >
              See How It Works
            </a>
          </div>
        </div>

        {/* Visual Split-Screen Product Preview (No Cluttered Lines) */}
        <div className="mt-14 mx-auto max-w-4xl rounded-2xl bg-[#11141C] p-4 sm:p-5 shadow-2xl">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Mini Chat Side */}
            <div className="flex flex-col justify-between rounded-xl bg-[#0B0D12] p-4 space-y-4">
              <div className="space-y-3">
                <div className="flex justify-end">
                  <div className="rounded-lg bg-[#7C6CFF]/20 px-3.5 py-2 text-xs text-[#F5F5F7]">
                    What are the main advantages of TCP?
                  </div>
                </div>
                <div className="rounded-xl bg-[#171B25] p-3.5 text-xs text-[#F5F5F7] leading-relaxed space-y-2.5">
                  <p>
                    TCP ensures reliable, ordered delivery between applications using
                    acknowledgements, automatic retransmission, and error checking.
                  </p>
                  <div className="inline-flex items-center gap-1.5 rounded-md bg-[#0B0D12] px-2.5 py-1 text-[11px] text-[#F5F5F7] ring-1 ring-[#7C6CFF]/50">
                    <BookOpen className="h-3 w-3 text-[#7C6CFF]" />
                    <span>Computer_Networks.pdf</span>
                    <span className="font-medium text-[#37C9B5]">p.42</span>
                  </div>
                </div>
              </div>
              <div className="rounded-lg bg-[#171B25] px-3 py-2 text-[11px] text-[#686E80]">
                Ask a follow-up question...
              </div>
            </div>

            {/* Mini Highlighted PDF Side */}
            <div className="rounded-xl bg-[#0B0D12] p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-[#969BAA]">
                <span className="flex items-center gap-1.5 text-[#F5F5F7] font-medium">
                  <FileText className="h-3.5 w-3.5 text-[#7C6CFF]" />
                  Computer_Networks.pdf
                </span>
                <span className="font-mono">Page 42 / 120</span>
              </div>
              <div className="rounded-lg bg-[#F5F5F7] p-4 text-[11px] text-[#171B25] leading-relaxed space-y-2 shadow-inner">
                <p className="font-semibold text-xs text-[#0B0D12]">
                  4.2 Transmission Control Protocol
                </p>
                <p className="text-[#4B5563]">
                  Unlike connectionless datagrams, applications often require guaranteed delivery
                  across unreliable links.
                </p>
                <p className="rounded bg-[#7C6CFF]/25 px-1.5 py-1 text-[#0B0D12] font-medium ring-1 ring-[#7C6CFF]/50">
                  TCP provides reliable data transmission through acknowledgements, packet
                  retransmission, and checksum error checking.
                </p>
                <p className="text-[#4B5563]">
                  Flow control further ensures that senders do not overwhelm slower receivers.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="bg-[#11141C]/50 py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="text-center max-w-xl mx-auto">
            <h2 className="text-2xl font-semibold text-[#F5F5F7]">Everything you need, nothing extra</h2>
            <p className="mt-2 text-sm text-[#969BAA]">
              Designed to help you read faster and trust every AI answer.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl bg-[#171B25] p-5 hover:bg-[#1D2230]/80 transition-colors"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#7C6CFF]/15 text-[#7C6CFF]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-[#F5F5F7]">{item.title}</h3>
                  <p className="mt-1.5 text-sm text-[#969BAA] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 className="text-center text-2xl font-semibold text-[#F5F5F7]">How It Works</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="rounded-xl bg-[#11141C] p-6">
                <span className="font-mono text-xs font-semibold text-[#37C9B5]">{item.step}</span>
                <h3 className="mt-2 text-base font-semibold text-[#F5F5F7]">{item.title}</h3>
                <p className="mt-1.5 text-sm text-[#969BAA] leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tech Stack */}
      <section id="tech-stack" className="py-12">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 text-center">
          <p className="text-xs font-medium uppercase tracking-wider text-[#686E80]">
            Powered By
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {TECH_STACK.map((name) => (
              <span
                key={name}
                className="rounded-full bg-[#171B25] px-3.5 py-1.5 text-xs text-[#969BAA]"
              >
                {name}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10">
        <div className="mx-auto flex max-w-5xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6">
          <BrandLogo to="/" size="sm" />
          <p className="text-xs text-[#686E80]">
            AI Document Assistant — RAG-Based PDF Search &amp; Chat
          </p>
        </div>
      </footer>
    </div>
  );
}
