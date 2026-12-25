import React, { Component } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'

export default class SectionErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = {
      hasError: false,
      requestId: null,
      retryCount: 0,
    }
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      requestId: error?.requestId || null,
    }
  }

  componentDidCatch(error) {
    console.error(`Section error (${this.props.name || 'section'}):`, error)
  }

  handleRetry = () => {
    this.setState((prev) => ({
      hasError: false,
      requestId: null,
      retryCount: prev.retryCount + 1,
    }))
    if (typeof this.props.onRetry === 'function') {
      this.props.onRetry()
    }
  }

  render() {
    if (this.state.hasError) {
      const label = this.props.title || 'this section'
      return (
        <section className="py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
          <div
            role="alert"
            className="bg-surface border border-sand rounded-2xl p-6 text-center max-w-lg mx-auto space-y-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded-full bg-ivory-soft text-maroon flex items-center justify-center mx-auto border border-maroon/35">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-ink">
              Could not display {label}
            </h2>
            <p className="text-sm text-ink-muted">
              Something went wrong while rendering this part of the page.
              {this.state.requestId ? ` (ref: ${this.state.requestId})` : ''}
            </p>
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-maroon hover:bg-maroon-hover text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try again
            </button>
          </div>
        </section>
      )
    }

    return <React.Fragment key={this.state.retryCount}>{this.props.children}</React.Fragment>
  }
}
