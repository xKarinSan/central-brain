import { useEffect, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import type { AppInfo } from '@shared/api'

function Placeholder(): React.JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    window.api.app.getInfo().then(setInfo)
  }, [])
  return (
    <main className="flex h-full items-center justify-center text-neutral-700">
      {info ? `${info.name} v${info.version} (${info.platform})` : 'Loading...'}
    </main>
  )
}

export default function App(): React.JSX.Element {
  return (
    <Routes>
      <Route path="/" element={<Placeholder />} />
    </Routes>
  )
}
