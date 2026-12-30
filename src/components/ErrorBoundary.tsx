import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  panelName: string;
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
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`ErrorBoundary caught error in ${this.props.panelName}:`, error, info);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="bg-white border border-[#E2E6EC] rounded-lg p-8 flex flex-col items-start gap-4"
        >
          <div className="flex items-center gap-2.5 text-[#B91C1C]">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h2 className="text-base font-semibold text-[#0F172A]">
              Unable to display {this.props.panelName}
            </h2>
          </div>
          <p className="text-sm text-[#475569] max-w-xl leading-relaxed">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            Retry panel
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
