import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Kutilmagan xatolik yuz berdi.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Game ErrorBoundary]', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            width: '100vw',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: 'radial-gradient(circle at top, #172a46, #0b1628)',
            color: '#f4f8ff',
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: 480,
              width: '100%',
              padding: '28px 26px',
              textAlign: 'center',
              borderColor: 'rgba(230, 57, 70, 0.55)',
            }}
          >
            <div style={{ fontSize: '2.5rem', marginBottom: 8 }}>⚠️</div>
            <h1
              style={{
                margin: '0 0 8px',
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                color: 'var(--accent-gold)',
              }}
            >
              O‘yinni ishga tushirishda xatolik
            </h1>
            <p
              style={{
                margin: '0 0 18px',
                color: 'var(--text-muted)',
                fontSize: '0.9rem',
                lineHeight: 1.5,
                wordBreak: 'break-word',
              }}
            >
              {this.state.message}
            </p>
            <button type="button" className="primary-btn" onClick={this.handleReload}>
              🔄 Sahifani yangilash
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

