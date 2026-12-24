import React, { Component } from 'react'
import BrandLogo from './BrandLogo'
import { isChunkLoadError } from '../../lib/chunkRecovery'

export default class ChunkAwareErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = {
      hasError: false,
      isChunkError: false,
      requestId: null,
      resetSeq: 0,
    }
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
      requestId: error?.requestId || null,
    }
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({
        hasError: false,
        isChunkError: false,
        requestId: null,
      })
    }
  }

  componentDidCatch(error) {
    console.error('Unhandled UI error:', error)
  }

  handleRetry = () => {
    this.setState((prev) => ({
      hasError: false,
      isChunkError: false,
      requestId: null,
      resetSeq: prev.resetSeq + 1,
    }))
    if (typeof this.props.onReset === 'function') {
      this.props.onReset()
    }
  }

  handleReload = () => {
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      const { isChunkError, requestId } = this.state
      const fullScreen = this.props.fullScreen !== false
      return (
        <div
          role="alert"
          className={`${fullScreen ? 'min-h-[100dvh]' : 'min-h-[55vh]'} bg-ivory flex items-center justify-center p-6`}
        >
          <div className="max-w-md w-full bg-surface border border-sand rounded-2xl p-6 sm:p-8 shadow-sm text-center space-y-4">
            <div className="flex justify-center">
              <BrandLogo size="lg" variant="circle" />
            </div>
            <h1 className="font-display text-2xl font-bold text-ink">
              {isChunkError ? 'Update available' : 'Something went wrong'}
            </h1>
            <p className="text-sm text-ink-muted">
              {isChunkError
                ? 'A new version of the site is available. Please reload.'
                : 'We hit an unexpected issue loading this view. Try again or reload the page.'}
            </p>
            {requestId && (
              <p className="text-xs font-mono text-ink-muted">Ref: {requestId}</p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {!isChunkError && (
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="inline-flex items-center justify-center px-5 py-2.5 min-h-[44px] rounded-xl border border-sand bg-white hover:bg-ivory-soft text-ink text-sm font-semibold cursor-pointer"
                >
                  Try again
                </button>
              )}
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center justify-center px-6 py-2.5 min-h-[44px] rounded-xl bg-maroon hover:bg-maroon-hover text-white text-sm font-semibold cursor-pointer"
              >
                {isChunkError ? 'Reload' : 'Reload page'}
              </button>
            </div>
          </div>
        </div>
      )
    }

    return <React.Fragment key={this.state.resetSeq}>{this.props.children}</React.Fragment>
  }
}
