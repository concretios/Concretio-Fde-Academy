// Last line of defence: an unexpected render error shows this page instead of a blank screen. It does not catch
// errors in event handlers or fetches; those keep their own messages.
import { Component, type ReactNode } from 'react';
import { getProgress } from './lib/store';
import { Button } from './ui';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    console.error(error);
    document.documentElement.dataset.theme = getProgress().theme; // the app may have crashed before it set the theme
  }
  render() {
    if (!this.state.failed) return this.props.children;
    // Both buttons load the page fresh, so the broken state cannot stay on screen.
    return (
      <main className="main" style={{ padding: '48px 24px', maxWidth: 560, margin: '0 auto' }}>
        <h1>Something went wrong</h1>
        <p className="muted">This page hit an unexpected error. Your saved progress is safe. Reload the page, or go back to Home.</p>
        <div className="row">
          <Button variant="primary" onClick={() => window.location.reload()}>Reload</Button>
          <Button onClick={() => { window.location.hash = '/'; window.location.reload(); }}>Go to Home</Button>
        </div>
      </main>
    );
  }
}
