import React from 'react'
import { useLocation } from 'react-router-dom'
import ChunkAwareErrorBoundary from './ChunkAwareErrorBoundary'

export default function RouteErrorBoundary({ children, fullScreen = false }) {
  const location = useLocation()
  const resetKey = `${location.pathname}${location.search}`

  return (
    <ChunkAwareErrorBoundary resetKey={resetKey} fullScreen={fullScreen}>
      {children}
    </ChunkAwareErrorBoundary>
  )
}
