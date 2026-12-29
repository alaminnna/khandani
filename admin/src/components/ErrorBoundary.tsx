import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, LogOut, RefreshCw } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected UI error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Khandani Admin ErrorBoundary]', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetSession = () => {
    try {
      useAuthStore.getState().logout();
      localStorage.removeItem('kf_admin_auth_v1');
    } catch {
      // ignore
    }
    window.location.href = '/login';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-lg space-y-4">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className="rounded-lg bg-muted p-3 font-mono text-xs text-muted-foreground break-words">
              {this.state.message}
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Reload
              </button>
              <button
                type="button"
                onClick={this.handleResetSession}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold hover:bg-muted"
              >
                <LogOut className="h-3.5 w-3.5" /> Clear Session &amp; Sign In
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
