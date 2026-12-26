import { lazy, memo, Suspense } from 'react'

const Formatted = lazy(() => import('./Markdown'))
export const RichText = memo(function RichText({
  value,
  plain = false,
}: {
  value: string
  plain?: boolean
}) {
  const raw = <pre className="plain">{value}</pre>
  if (plain || value.length > 80000) return raw
  return (
    <Suspense fallback={raw}>
      <Formatted value={value} />
    </Suspense>
  )
})
