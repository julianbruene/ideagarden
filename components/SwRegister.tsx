'use client'

import { useEffect } from 'react'

export default function SwRegister() {
  useEffect(() => {
    // Dev chunks aren't content-hashed, so the SW's cache-first rule would
    // serve stale code locally — only register in production.
    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()))
      return
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((err) => console.error('SW registration failed:', err))
    }
  }, [])

  return null
}
