import type { VaultStatus } from '../types'

export function Brand() {
  return <span className="brand"><img src="/favicon.svg" alt="" width="36" height="36" />DigitalWill</span>
}

const icons = {
  LOCKED: 'M7 10V7a5 5 0 0 1 10 0v3M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2M12 14v3',
  UNLOCKED: 'M7 10V7a5 5 0 0 1 10 0M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2M9 15l2 2 4-4',
  CANCELLED: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M6 6l12 12',
  DRAFT: 'M14 5l5 5M4 20l5-1L21 7l-4-4L5 15z',
  ALL: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
}
export function Icon({ type }: { type: VaultStatus | 'ALL' }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[type]} /></svg>
}

export function VaultArt() {
  return (
    <svg className="vault-art" aria-hidden="true" viewBox="0 0 480 320" fill="none">
      <defs>
        <linearGradient id="edge" x2="1" y2="1">
          <stop stopColor="#e5f8ff"/><stop offset=".33" stopColor="#839aff"/>
          <stop offset=".68" stopColor="#7835df"/><stop offset="1" stopColor="#e1bcff"/>
        </linearGradient>
        <linearGradient id="crystal" x2=".8" y2="1">
          <stop stopColor="#b2d6ff" stopOpacity=".95"/><stop offset=".34" stopColor="#7e83ff" stopOpacity=".75"/>
          <stop offset=".7" stopColor="#4c31bd" stopOpacity=".9"/><stop offset="1" stopColor="#bb88ff"/>
        </linearGradient>
        <radialGradient id="aura">
          <stop stopColor="#7869ff" stopOpacity=".62"/><stop offset="1" stopColor="#6939fa" stopOpacity="0"/>
        </radialGradient>
        <path id="spark" d="M0-11Q1-1 10 0 1 1 0 11-1 1-10 0-1-1 0-11" fill="#e2eaff"/>
      </defs>
      <ellipse cx="240" cy="160" rx="236" ry="158" fill="url(#aura)"/>
      <g stroke="url(#edge)" transform="rotate(-16 240 168)">
        <ellipse cx="240" cy="168" rx="211" ry="74" opacity=".48"/>
        <ellipse cx="240" cy="168" rx="185" ry="61" opacity=".35"/>
        <circle cx="29" cy="168" r="5" fill="#abdbff"/>
        <circle cx="419" cy="129" r="4" fill="#cdbaff"/>
      </g>
      <g className="lock-float">
        <g transform="translate(240 158) rotate(-9) skewX(-4)">
          <path d="M-39-8v-39a42 42 0 0 1 84 0v39" stroke="#42358d" strokeWidth="22"/>
          <path d="M-44-8v-44a42 42 0 0 1 84 0v44" stroke="url(#edge)" strokeWidth="18"/>
          <path d="M-50-15v-37a48 48 0 0 1 48-48" stroke="#fff" strokeOpacity=".8" strokeWidth="3"/>
          <rect x="-63" y="-24" width="146" height="115" rx="25" fill="#3d29a8" stroke="url(#edge)" strokeWidth="3"/>
          <rect x="-77" y="-30" width="146" height="115" rx="25" fill="url(#crystal)" stroke="url(#edge)" strokeWidth="3"/>
          <rect x="-71" y="-24" width="134" height="103" rx="20" stroke="#fff" strokeOpacity=".32"/>
          <path d="M-76 31V-5q0-24 25-24H47Q-5 14-76 31" fill="white" opacity=".15"/>
          <path d="M-10 31a14 14 0 1 1 12 0l4 21h-20z" fill="#24175e" stroke="#c8caff" strokeWidth="2"/>
        </g>
      </g>
      <path d="M37 226a211 74 -16 0 0 406-116" stroke="url(#edge)" opacity=".85" strokeWidth="1.5"/>
      <use href="#spark" x="116" y="103"/><use href="#spark" x="359" y="208"/>
      <use href="#spark" x="175" y="149"/><use href="#spark" x="340" y="56"/>
    </svg>
  )
}
