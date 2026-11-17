export function Aircraft({
  spectre = false,
  facing = 0,
}: {
  spectre?: boolean;
  facing?: number;
}) {
  return (
    <svg
      viewBox="0 0 300 300"
      role="img"
      aria-label={spectre ? "Spectre aircraft" : "Interceptor aircraft"}
      style={{ transform: `rotate(${facing * 90}deg)` }}
    >
      <defs>
        <linearGradient
          id={spectre ? "spectre-metal" : "interceptor-metal"}
          x2="1"
          y2="1"
        >
          <stop stopColor="#b1d7e0" />
          <stop offset=".45" stopColor="#344e64" />
          <stop offset="1" stopColor="#142638" />
        </linearGradient>
      </defs>
      <path
        d={
          spectre
            ? "M150 18 183 109 273 216 186 199 165 239 150 224 135 239 114 199 27 216 117 109Z"
            : "M150 12 168 102 263 199 261 217 174 186 181 248 210 269 210 280 156 260 144 260 90 280 90 269 119 248 126 186 39 217 37 199 132 102Z"
        }
        fill={`url(#${spectre ? "spectre-metal" : "interceptor-metal"})`}
        stroke="#88bccb"
        strokeWidth="1.5"
      />
      <path d="M150 38 159 120 150 147 141 120Z" fill="#63e5dc" opacity=".7" />
      <path
        d="M150 148V255 M130 183 64 208 M170 183 236 208"
        fill="none"
        stroke="#638896"
      />
      <path
        d="M141 261 145 290 150 271 155 290 159 261"
        fill="#64e8e0"
        opacity=".8"
      />
    </svg>
  );
}
