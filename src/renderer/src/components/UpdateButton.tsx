import { useEffect, useState } from 'react'

/** Shown once a newer version has downloaded (plan 15). */
export function UpdateButton(): React.JSX.Element | null {
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    const stop = window.api.update.onReady(setVersion)
    // It may have downloaded before this page was listening.
    void window.api.update.ready().then((ready) => ready && setVersion(ready))
    return stop
  }, [])

  if (!version) return null
  return (
    <div className="px-2 pb-2">
      <button
        type="button"
        onClick={() => void window.api.update.install()}
        title={`Version ${version} is ready. If you ignore this, it installs when you close the app.`}
        className="w-full rounded-md border border-neutral-300 px-2 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-200/60"
      >
        Restart to update
        <span className="ml-1 font-normal text-neutral-500">v{version}</span>
      </button>
    </div>
  )
}
