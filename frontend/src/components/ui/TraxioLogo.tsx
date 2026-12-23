import { useId } from 'react'

interface TraxioLogoProps {
  collapsed?: boolean
  size?: 'sm' | 'md' | 'lg'
}

export function TraxioLogo({ collapsed = false, size = 'md' }: TraxioLogoProps) {
  const uid = useId().replace(/:/g, '')
  const arrowGradId = `traxioArrowGrad_${uid}`
  const bodyGradId = `traxioBodyGrad_${uid}`

  const iconH = size === 'sm' ? 28 : size === 'lg' ? 40 : 32
  const iconW = Math.round((iconH * 64) / 60)
  const textH = size === 'sm' ? 18 : size === 'lg' ? 26 : 21
  const textW = Math.round((textH * 180) / 34)

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      {/* Icon Mark (T + rising analytics bars + blue-violet arrow) */}
      <svg
        width={iconW}
        height={iconH}
        viewBox="0 0 64 60"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 block"
      >
        <defs>
          <linearGradient id={arrowGradId} x1="12" y1="54" x2="58" y2="8" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="55%" stopColor="#4F6EF7" />
            <stop offset="100%" stopColor="#6D5EF8" />
          </linearGradient>
          <linearGradient id={bodyGradId} x1="2" y1="6" x2="48" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F1F5F9" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>
        </defs>

        {/* Top slanted T-bar (high-contrast silver-white for dark UI) */}
        <path d="M12 6H48V18H28L12 29V6Z" fill="#CBD5E1" />
        <path d="M2 27L12 6H48V16H27L20 27H2Z" fill={`url(#${bodyGradId})`} />

        {/* 3 rising analytics bars inside top T-bar */}
        <rect x="19" y="17" width="4" height="6" rx="0.8" fill="#2563EB" />
        <rect x="25.5" y="13" width="4" height="10" rx="0.8" fill="#3B82F6" />
        <rect x="32" y="9" width="4" height="14" rx="0.8" fill="#6366F1" />

        {/* Bottom-right T stem */}
        <path d="M27 38C27 33 32 29 38 25V44L27 54V38Z" fill={`url(#${bodyGradId})`} />

        {/* Bright blue-to-violet rising arrow forming the T stem & curve */}
        <path
          d="M15 54V37C15 33.2 16.9 29.7 20 27.5L36.5 16.5C39.2 14.7 42.3 13.8 45.5 13.8H48V6L61 17.5L48 29V21.8H45.2C43.1 21.8 41.1 22.4 39.4 23.6L25 33.4C23.7 34.3 23 35.7 23 37.3V54H15Z"
          fill={`url(#${arrowGradId})`}
        />
      </svg>

      {/* Wordmark TRAXIO (hidden when sidebar is collapsed) */}
      {!collapsed && (
        <svg
          width={textW}
          height={textH}
          viewBox="0 0 180 34"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="shrink-0 block"
        >
          {/* T */}
          <path d="M2 4H26V10H17.5V30H10.5V10H2V4Z" fill="#F8FAFC" />
          {/* R */}
          <path
            d="M32 4H47.5C53.2 4 56.5 7.1 56.5 12C56.5 15.6 54.5 18.2 51.2 19.3L57.5 30H49.7L44.2 20.3H39V30H32V4ZM39 10V14.8H46.8C48.6 14.8 49.6 13.8 49.6 12.4C49.6 11 48.6 10 46.8 10H39Z"
            fill="#F8FAFC"
          />
          {/* A with purple inner triangle */}
          <path d="M74.5 4H82.5L94 30H86.3L78.5 11.4L70.7 30H63L74.5 4Z" fill="#F8FAFC" />
          <path d="M78.5 17.5L83.2 28.5H73.8L78.5 17.5Z" fill="#6D5EF8" />
          {/* X */}
          <path
            d="M97 4H105.2L111.8 13.2L118.4 4H126.4L116 17L127 30H118.8L111.7 20.5L104.6 30H96.5L107.4 16.9L97 4Z"
            fill="#F8FAFC"
          />
          {/* I */}
          <path d="M133 4H140V30H133V4Z" fill="#F8FAFC" />
          {/* O */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M162.5 3.5C170.8 3.5 176.8 9.2 176.8 17C176.8 24.8 170.8 30.5 162.5 30.5C154.2 30.5 148.2 24.8 148.2 17C148.2 9.2 154.2 3.5 162.5 3.5ZM162.5 9.8C158.1 9.8 155.3 12.8 155.3 17C155.3 21.2 158.1 24.2 162.5 24.2C166.9 24.2 169.7 21.2 169.7 17C169.7 12.8 166.9 9.8 162.5 9.8Z"
            fill="#F8FAFC"
          />
        </svg>
      )}
    </div>
  )
}
