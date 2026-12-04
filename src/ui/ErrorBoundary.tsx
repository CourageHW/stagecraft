import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[stagecraft] UI crashed', error, info.componentStack);
  }

  private resetScene = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('scene');
    window.location.replace(url.toString());
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash">
        <div className="crash__card">
          <span className="crash__code mono">ERR · STAGE HALTED</span>
          <h1>Stagecraft hit a snag.</h1>
          <p>The studio UI threw an unexpected error. Your scene was not uploaded anywhere — everything runs locally.</p>
          <pre className="mono">{error.message}</pre>
          <div className="crash__btns">
            <button type="button" className="sc-btn sc-btn--ghost" onClick={() => this.setState({ error: null })}>
              Try again
            </button>
            <button type="button" className="sc-btn sc-btn--primary" onClick={this.resetScene}>
              Reload with default template
            </button>
          </div>
        </div>
      </div>
    );
  }
}
