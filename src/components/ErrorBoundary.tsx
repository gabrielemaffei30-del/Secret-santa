import { Component, type ErrorInfo, type ReactNode } from 'react';
import { formatAppError } from '../utils/errorHandling';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: formatAppError(
        error,
        'Si è verificato un errore imprevisto durante il caricamento.'
      ),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F4F7F5] px-5 py-12">
          <div className="max-w-md rounded-3xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
            <h1 className="font-editorial text-2xl font-extrabold text-zinc-900">
              Qualcosa è andato storto
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600">{this.state.message}</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-[#166534] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#14532D]"
              >
                Ricarica la pagina
              </button>
              <a
                href="./"
                className="rounded-xl border border-zinc-200 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Torna alla Home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
