import { Link } from 'react-router-dom';
import { ArrowRight, FileText, Search, ShieldCheck, BookOpen } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { useAuth } from '../contexts/AuthContext';

const FEATURES = [
  {
    icon: FileText,
    title: 'PDF Text & Page Indexing',
    description: 'Upload PDFs and extract every page cleanly with exact page numbers preserved.',
  },
  {
    icon: Search,
    title: 'Semantic Vector Search',
    description: 'Sentence Transformers and FAISS find relevant passages by meaning, not just keywords.',
  },
  {
    icon: BookOpen,
    title: 'Verified Page Citations',
    description: 'Every answer links back to the exact PDF filename and page numbers retrieved.',
  },
  {
    icon: ShieldCheck,
    title: 'Private & Authenticated',
    description: 'Firebase Authentication isolates your documents and chat history to your account.',
  },
];

const WORKFLOW_STEPS = [
  { step: '01', title: 'Upload PDFs', description: 'Drop one or more PDF files into your workspace.' },
  { step: '02', title: 'Index Pages', description: 'Text is chunked and stored in your private FAISS vector store.' },
  { step: '03', title: 'Ask Questions', description: 'Semantic search retrieves the best matching excerpts.' },
  { step: '04', title: 'Get Cited Answers', description: 'Groq LLM answers strictly from your files with page numbers.' },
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
      <header className="border-b border-white/8">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 sm:px-6 py-4">
          <BrandLogo to="/" />
          <nav className="hidden md:flex items-center gap-6 text-sm text-[#969BAA]">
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
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-3xl px-4 sm:px-6 pt-20 pb-16 text-center">
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#F5F5F7] leading-tight">
          Your Documents. Your Knowledge. One AI Assistant.
        </h1>

        <p className="mt-5 text-base text-[#969BAA] leading-relaxed max-w-xl mx-auto">
          Upload PDF documents and ask questions in plain English. Get clear answers grounded in
          your files with verified page citations.
        </p>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to={user ? '/dashboard' : '/signup'}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#7C6CFF] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors"
          >
            Get Started
            <ArrowRight className="h-4 w-4" />
          </Link>
          <a
            href="#how-it-works"
            className="inline-flex w-full sm:w-auto items-center justify-center rounded-lg border border-white/10 px-6 py-2.5 text-sm text-[#F5F5F7] hover:bg-white/5 transition-colors"
          >
            How It Works
          </a>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-t border-white/8 py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 className="text-xl font-semibold text-[#F5F5F7]">Features</h2>
          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex gap-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#171B25] text-[#7C6CFF]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#F5F5F7]">{item.title}</h3>
                    <p className="mt-1 text-sm text-[#969BAA] leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-t border-white/8 py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 className="text-xl font-semibold text-[#F5F5F7]">How It Works</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="space-y-1.5">
                <span className="font-mono text-xs text-[#37C9B5]">{item.step}</span>
                <h3 className="text-sm font-semibold text-[#F5F5F7]">{item.title}</h3>
                <p className="text-sm text-[#969BAA] leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tech Stack */}
      <section id="tech-stack" className="border-t border-white/8 py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 className="text-xl font-semibold text-[#F5F5F7]">Technology Stack</h2>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {TECH_STACK.map((name) => (
              <span
                key={name}
                className="rounded-lg border border-white/10 bg-[#171B25] px-3.5 py-1.5 text-xs text-[#F5F5F7]"
              >
                {name}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/8 py-8">
        <div className="mx-auto flex max-w-5xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6">
          <BrandLogo to="/" size="sm" />
          <p className="text-xs text-[#686E80]">AI Document Assistant — RAG-Based PDF Search &amp; Chat</p>
        </div>
      </footer>
    </div>
  );
}
