/** The cargo bike with a rocket. `flight.ts` moves the groups by class name; the flame colour comes from `RocketShip`. */
export function CargoBike() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 240 200"
      style={{ display: 'block', width: '100%', overflow: 'visible' }}
    >
      <g className="next-thrust" style={{ transformOrigin: '20px 112px' }}>
        <g className="next-flame" style={{ transformOrigin: '20px 112px' }}>
          <path d="M20 104Q-24 108 -52 113Q-24 119 20 121Z" fill="url(#next-fire)" />
        </g>
      </g>
      <path d="M54 156L44 122M66 112H40" stroke="#c3c6cd" strokeWidth="4" />
      <path d="M28 100H58Q68 104 70 112Q68 121 58 124H28Z" fill="#F5F1E9" />
      <path d="M28 112H70Q68 121 58 124H28Z" fill="#5F8575" />
      <path d="M28 102L16 97V127L28 122Z" fill="#3b3e45" />
      <path d="M36 100V124" stroke="#ffe14d" strokeWidth="4" />
      <g fill="none" stroke="#c3c6cd" strokeWidth="4">
        <circle cx="54" cy="156" r="28" />
        <circle cx="206" cy="162" r="21" />
      </g>
      <g className="next-wheel" style={{ transformOrigin: '54px 156px' }}>
        <path
          d="M54 128V184M26 156H82M34 136L74 176M74 136L34 176"
          stroke="#9a9ea8"
          strokeWidth="1.5"
        />
      </g>
      <g className="next-wheel" style={{ transformOrigin: '206px 162px' }}>
        <path
          d="M206 141V183M185 162H227M191 147L221 177M221 147L191 177"
          stroke="#9a9ea8"
          strokeWidth="1.5"
        />
      </g>
      <path
        d="M54 156L82 112L116 156H54M82 112L76 98M66 98H90M116 156L134 104M116 156H206"
        stroke="#ffe14d"
        strokeWidth="5"
        fill="none"
        strokeLinejoin="round"
      />
      <path d="M134 104L126 88H144" stroke="#c3c6cd" strokeWidth="4" fill="none" />
      <path d="M144 112H222L212 150H154Z" fill="#8a6340" />
      <path d="M147 124H219M151 137H215" stroke="#6b4a2f" strokeWidth="3" />
      <path
        d="M164 112q-10 -20 2 -32q10 16 2 32M186 112q-12 -26 2 -42q12 22 2 42M206 112q-8 -16 4 -28q8 14 0 28"
        fill="#6BAA91"
      />
      <circle cx="188" cy="70" r="8" fill="#ffe14d" />
      <circle cx="188" cy="70" r="3" fill="#6b4a2f" />
      <path d="M80 98Q72 66 92 56L112 62Q116 82 102 100Z" fill="#F5F1E9" />
      <rect x="66" y="54" width="20" height="34" rx="7" fill="#9a9ea8" />
      <path
        className="next-arm"
        style={{ transformOrigin: '108px 70px' }}
        d="M108 70Q124 84 136 88"
        stroke="#F5F1E9"
        strokeWidth="11"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M94 98Q122 104 114 128L118 152"
        stroke="#e8e0d4"
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path d="M112 158h16" stroke="#4a4e57" strokeWidth="8" strokeLinecap="round" />
      <circle cx="104" cy="36" r="24" fill="#F5F1E9" />
      <path d="M100 22Q126 20 126 38Q124 52 104 50Q92 36 100 22Z" fill="#17191d" />
      <path
        d="M108 27Q118 27 120 36"
        stroke="#ffe14d"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M94 74h12" stroke="#4a4e57" strokeWidth="5" />
    </svg>
  );
}
