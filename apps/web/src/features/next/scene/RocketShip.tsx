/** The ship with its garden. `flight.ts` moves the groups by class name. */
export function RocketShip() {
  return (
    <svg
      aria-hidden="true"
      viewBox="-110 0 730 300"
      style={{ display: 'block', width: '100%', overflow: 'visible' }}
    >
      <defs>
        <linearGradient id="next-hull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffdf6" />
          <stop offset=".5" stopColor="#e8e0d4" />
          <stop offset="1" stopColor="#9a9ea8" />
        </linearGradient>
        <linearGradient id="next-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".5" />
          <stop offset="1" stopColor="#93a3bd" stopOpacity=".22" />
        </linearGradient>
        <linearGradient id="next-fire" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#fffbe0" />
          <stop offset=".3" stopColor="#ffe14d" />
          <stop offset="1" stopColor="#f0893a" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="next-thrust" style={{ transformOrigin: '66px 170px' }}>
        <g className="next-flame" style={{ transformOrigin: '66px 170px' }}>
          <path d="M66 136Q-40 146 -108 158Q-30 168 66 166Z" fill="url(#next-fire)" />
          <path d="M66 178Q-60 188 -130 200Q-30 214 66 212Z" fill="url(#next-fire)" />
        </g>
      </g>
      <g className="next-fin" style={{ transformOrigin: '180px 118px' }}>
        <path d="M150 118L70 44Q60 36 78 36L122 40Q134 42 142 50L222 118Z" fill="#4a4e57" />
        <path d="M150 118L92 64L138 58L206 118Z" fill="#7d828d" />
        <circle
          cx="122"
          cy="76"
          r="10"
          fill="none"
          stroke="#ffe14d"
          strokeWidth="5"
          strokeDasharray="3.9 3.95"
        />
        <circle cx="122" cy="76" r="6" fill="none" stroke="#ffe14d" strokeWidth="3" />
      </g>
      <g>
        <rect x="54" y="130" width="46" height="40" rx="6" fill="#3b3e45" />
        <path d="M54 134L38 126V174L54 166Z" fill="#9a9ea8" />
        <rect x="54" y="174" width="46" height="42" rx="6" fill="#3b3e45" />
        <path d="M54 178L36 168V222L54 212Z" fill="#9a9ea8" />
        <path d="M66 130V170M78 130V170M66 174V216M78 174V216" stroke="#9a9ea8" strokeWidth="2.5" />
      </g>
      <path d="M194 116C194 44 246 16 302 16C358 16 412 44 412 116Z" fill="#17191d" />
      <path d="M200 116Q230 98 268 108T340 104T408 116Z" fill="#6b4a2f" />
      <g className="next-plants" style={{ transformOrigin: '302px 112px' }}>
        <path d="M244 108V66M362 106V72M302 106V48" stroke="#8a6340" strokeWidth="5" />
        <g fill="#7d828d">
          <circle cx="244" cy="58" r="20" />
          <circle cx="230" cy="70" r="13" />
          <circle cx="260" cy="70" r="13" />
          <path d="M362 34L382 70H342ZM362 54L388 90H336Z" />
        </g>
        <g fill="#8AC9B0">
          <circle cx="250" cy="51" r="11" />
          <path d="M362 34L382 70H364ZM362 54L388 90H366Z" />
        </g>
        <path
          d="M302 88q-16 -4 -20 -18q17 1 20 18M302 80q16 -4 20 -18q-17 1 -20 18"
          fill="#6BAA91"
        />
        <g fill="#ffe14d">
          {Array.from({ length: 12 }, (_, i) => (
            <ellipse
              key={i}
              cx="302"
              cy="33"
              rx="4"
              ry="9"
              transform={`rotate(${i * 30} 302 46)`}
            />
          ))}
        </g>
        <circle cx="302" cy="46" r="8" fill="#6b4a2f" />
        <path
          d="M216 112q-2 -14 4 -20M278 108q2 -12 -4 -18M332 106q-2 -10 6 -16M396 114q2 -12 -4 -16"
          stroke="#8AC9B0"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
      </g>
      <path
        d="M194 116C194 44 246 16 302 16C358 16 412 44 412 116Z"
        fill="url(#next-glass)"
        stroke="#F5F1E9"
        strokeWidth="5"
      />
      <path
        d="M248 28Q232 66 230 116M302 16V30M356 28Q374 66 376 116M202 74H404"
        stroke="#F5F1E9"
        strokeWidth="2.5"
        fill="none"
        opacity=".65"
      />
      <path
        d="M212 92Q218 52 252 36"
        stroke="#fff"
        strokeWidth="7"
        strokeLinecap="round"
        fill="none"
        opacity=".75"
      />
      <path
        d="M88 172C104 126 190 114 300 114L430 114C512 114 572 142 606 180C574 216 502 234 420 234L170 234C120 234 94 214 88 172Z"
        fill="url(#next-hull)"
      />
      <path
        d="M89 180L606 180C574 216 502 234 420 234L170 234C120 234 94 214 89 180Z"
        fill="#5F8575"
      />
      <path d="M100 206H556C520 224 474 234 420 234H170C134 234 112 224 100 206Z" fill="#3b3e45" />
      <path d="M90 180H606" stroke="#ffe14d" strokeWidth="5" />
      <path
        d="M176 118V233M286 114V180M404 114V233M330 180V233M452 116V180"
        stroke="#8d9098"
        strokeWidth="2"
        opacity=".8"
      />
      <path
        d="M112 160h2M112 198h2M184 126h2M184 172h2M278 122h2M278 172h2M294 172h2M396 122h2M396 172h2M184 226h2M322 190h2M338 190h2M396 226h2M412 226h2"
        stroke="#5b5f68"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <g fill="#17191d" stroke="#5b5f68" strokeWidth="4">
        <circle cx="204" cy="148" r="13" />
        <circle cx="244" cy="148" r="13" />
        <circle cx="312" cy="148" r="13" />
        <circle cx="352" cy="148" r="13" />
      </g>
      <g fill="#ffe14d">
        <circle cx="204" cy="148" r="8" />
        <circle cx="312" cy="148" r="8" />
        <circle cx="352" cy="148" r="8" />
      </g>
      <path d="M307 156a5 6 0 0 1 10 0M200 156a5 6 0 0 1 9 0" fill="#3b3e45" />
      <circle cx="312" cy="146" r="3" fill="#3b3e45" />
      <circle cx="204" cy="146" r="3" fill="#3b3e45" />
      <text
        x="190"
        y="201"
        fontFamily="Raleway, sans-serif"
        fontWeight="700"
        fontSize="18"
        letterSpacing="3"
        fill="#F5F1E9"
      >
        NEXT 01
      </text>
      <path
        d="M420 190h18l-10 14h-18zM446 190h18l-10 14h-18zM472 190h18l-10 14h-18z"
        fill="#ffe14d"
      />
      <path
        d="M470 126C520 132 558 152 580 174L502 174C482 174 468 160 470 126Z"
        fill="#17191d"
        stroke="#5b5f68"
        strokeWidth="4"
      />
      <path
        d="M482 138C516 142 542 156 560 169L506 169C492 169 482 158 482 138Z"
        fill="#ffe14d"
        opacity=".9"
      />
      <circle cx="512" cy="157" r="7" fill="#17191d" />
      <path d="M500 172q12 -16 24 0" fill="#17191d" />
      <path d="M496 140Q530 148 552 164" stroke="#fff" strokeWidth="3" fill="none" opacity=".8" />
      <path
        d="M430 114V84M430 92h16M430 84l-9 -8M430 84l9 -8"
        stroke="#c3c6cd"
        strokeWidth="3"
        fill="none"
      />
      <circle className="next-tw" cx="430" cy="82" r="4" fill="#f0893a" />
      <g className="next-fin2" style={{ transformOrigin: '250px 234px' }}>
        <path d="M210 234L160 276Q152 284 166 284H236Q248 284 256 276L300 234Z" fill="#4a4e57" />
        <path d="M182 262H268M226 234L190 284" stroke="#6BAA91" strokeWidth="2.5" />
        <path d="M160 278h22" stroke="#f0893a" strokeWidth="5" />
      </g>
    </svg>
  );
}
