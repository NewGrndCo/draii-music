
import React, { Component, ReactNode } from 'react';
import { ArrowLeft, RotateCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <main className="grid min-h-screen min-h-[100dvh] w-full place-items-center bg-[#0b0a16] px-5 py-6 text-white [background-image:radial-gradient(ellipse_at_50%_22%,#221b43_0%,transparent_65%)]">
          <section
            aria-labelledby="player-error-title"
            className="w-full max-w-[27rem] rounded-3xl border border-violet-300/20 bg-[#141221] p-6 shadow-2xl shadow-black/40 sm:p-8"
          >
            <img
              src="/lovable-uploads/5ae7ab3a-8c2b-4cbe-9d1d-322b4912ca63.png"
              alt="Draii Rynell logo"
              className="mb-5 h-12 w-auto max-w-full object-contain"
            />

            <div role="alert">
              <h1 id="player-error-title" className="text-2xl font-semibold leading-tight tracking-tight">
                The player hit a snag
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                An unexpected error stopped the player. Reload this page to try again.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-200 px-4 py-2 text-sm font-semibold text-[#221532] transition-colors hover:bg-violet-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-200"
              >
                <RotateCw size={16} aria-hidden="true" /> Reload
              </button>
              {window.location.pathname !== '/' && (
                <a
                  href="/"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-200"
                >
                  <ArrowLeft size={16} aria-hidden="true" /> Back to home
                </a>
              )}
            </div>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
