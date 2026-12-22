import { useEffect, useState } from 'react'

// Keep the first six stars evenly spread on narrow screens.
const points = [
  [9, 23], [84, 15], [22, 77], [93, 61], [51, 91], [43, 39],
  [5, 87], [69, 26], [15, 48], [96, 33], [35, 12], [79, 86],
]

export default function Starfield() {
  const [paused, setPaused] = useState(document.hidden)
  useEffect(() => {
    const update = () => setPaused(document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  return (
    <div className="starfield" aria-hidden="true">
      {points.map(([x, y], i) => (
        <span key={i} style={{
          left: `${x}%`, top: `${y}%`,
          animationDelay: `-${i * 2.7}s`,
          animationDuration: `${10 + i % 5 * 2}s`,
          animationPlayState: paused ? 'paused' : 'running',
        }} />
      ))}
    </div>
  )
}
