import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readableMessage = 'Terjadi gangguan tak terduga saat memuat aplikasi.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed?.error) {
        if (parsed.error.includes('Quota exceeded')) {
          readableMessage =
            'Kuota harian basis data Firestore telah mencapai batas. Silakan coba kembali setelah kuota direset.';
        } else if (parsed.error.includes('Missing or insufficient permissions')) {
          readableMessage =
            'Akses ditolak oleh aturan keamanan basis data. Pastikan Anda masuk dengan akun yang berwenang.';
        } else {
          readableMessage = parsed.error;
        }
      }
    } catch {
      if (error.message) {
        readableMessage = error.message;
      }
    }
    return { hasError: true, message: readableMessage };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF8F3] text-[#15241D] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E6DFD0] rounded-2xl p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-700 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-[#163B2C] mb-2">
              Terjadi Kendala Sistem
            </h1>
            <p className="text-sm text-[#4A5D53] leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#163B2C] text-[#FAF8F3] text-sm font-medium hover:bg-[#1F4E3B] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
