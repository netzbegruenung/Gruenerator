import { Component, type ErrorInfo, type ReactNode } from 'react';

import { captureReactError } from './monitoring';

interface Props {
  children: ReactNode;
  fallback: (error: unknown) => ReactNode;
}

/** The last boundary of the page: reports the error and shows `fallback`. */
export class RootErrorBoundary extends Component<Props, { failed: boolean; error: unknown }> {
  state = { failed: false, error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    captureReactError(error, info);
  }

  render() {
    return this.state.failed ? this.props.fallback(this.state.error) : this.props.children;
  }
}
