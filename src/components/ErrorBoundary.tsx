import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kendala saat memuat halaman.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('App ErrorBoundary:', error, info);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleClearAndReload = (): void => {
    try {
      localStorage.clear();
    } catch {
      // Ignore storage access errors on restricted mobile WebViews
    }
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F8FB] px-4 py-10 text-[#0B1B33]">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
            <h1 className="text-lg font-bold text-[#0B1B33]">
              Halaman Gagal Dimuat
            </h1>
            <p className="text-sm leading-relaxed text-[#4E5E77]">
              Terjadi kendala pada browser perangkat ini. Coba muat ulang halaman atau buka
              melalui browser Chrome / Safari terbaru.
            </p>
            {this.state.message && (
              <p className="break-words rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                {this.state.message}
              </p>
            )}
            <div className="flex flex-col gap-2 pt-1 sm:flex-row">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg bg-[#071A36] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] cursor-pointer"
              >
                Muat Ulang
              </button>
              <button
                type="button"
                onClick={this.handleClearAndReload}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1B33] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Bersihkan Cache
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
