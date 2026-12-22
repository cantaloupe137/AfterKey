import { useEffect, useRef } from 'react'

// Keep the first six stars evenly spread on narrow screens.
const points = [
  [9, 23], [84, 15], [22, 77], [93, 61], [51, 91], [43, 39],
  [5, 87], [69, 26], [15, 48], [96, 33], [35, 12], [79, 86],
]

export default function Starfield() {
  const sky = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const layer = sky.current!
    let timer: number | undefined
    function resume() {
      timer = undefined
      layer.classList.toggle('paused', document.hidden)
    }
    function pause() {
      if (timer === undefined) layer.classList.add('paused')
      window.clearTimeout(timer)
      timer = window.setTimeout(resume, 180)
    }
    function onVisibility() {
      window.clearTimeout(timer)
      resume()
    }
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('scroll', pause, { passive: true })
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('scroll', pause)
    }
  }, [])

  return (
    <div ref={sky} className="starfield" aria-hidden="true">
      {points.map(([x, y], i) => (
        <span key={i} style={{
          left: `${x}%`, top: `${y}%`,
          animationDelay: `-${i * 2.7}s`,
          animationDuration: `${10 + i % 5 * 2}s`,
        }} />
      ))}
    </div>
  )
}
