/** Ba cảnh nền Staff Tactics, vẽ bằng SVG (1600×800) nên nhẹ và nét ở mọi mức phóng. Lớp .fx là hiệu ứng, tắt được. */
import type { ArenaId } from "@/domain/tactics/arenas";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Số "ngẫu nhiên" cố định theo chỉ số, để máy chủ và trình duyệt vẽ giống nhau. */
const noise = (i: number, k = 1) => ((i * (73 + k * 11) + k * 151) % 97) / 97;
const hexPoints = (cx: number, cy: number, r: number, flat = 1) =>
  range(6).map((i) => [Math.round(cx + r * Math.cos((Math.PI / 3) * i)), Math.round(cy + r * flat * Math.sin((Math.PI / 3) * i))].join(",")).join(" ");

/* ================= CHICKEN TALK – FIRE KITCHEN ================= */

const FLAME = "M0 0C-26-14-24-46-8-66C-8-50 2-48 4-58C8-76 0-88-4-104C22-88 34-58 28-30C26-12 16-2 0 0Z";

/** Đèn lồng xanh đỏ truyền thống Hàn Quốc. */
function Lantern({ x, drop }: { x: number; drop: number }) {
  return (
    <g transform={`translate(${x} 44)`}>
      <path d={`M0 0V${drop}`} stroke="#1a0603" strokeWidth="3" />
      <g className="fx-sway" style={{ animationDelay: `${-x / 400}s` }}>
        <circle cy={drop + 42} r="92" fill="url(#f-glow)" />
        <path d={`M-22 ${drop}h44l8 12v60l-8 12h-44l-8-12v-60z`} fill="#c9281c" />
        <path d={`M-30 ${drop + 44}h60v28l-8 12h-44l-8-12z`} fill="#1f4f8f" />
        <path d={`M-30 ${drop + 40}h60v7h-60z`} fill="#f6c94a" />
        <path d={`M-10 ${drop + 2}v80M10 ${drop + 2}v80`} stroke="#00000033" strokeWidth="2" />
        <path d={`M0 ${drop + 84}v26M-5 ${drop + 84}v20M5 ${drop + 84}v20`} stroke="#f6c94a" strokeWidth="3" />
      </g>
    </g>
  );
}

/** Mặt quầy có chiều dày, nhìn chéo từ trên xuống. */
function Counter({ x, y, w, h, top, side, trim }: { x: number; y: number; w: number; h: number; top: string; side: string; trim: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cy={h / 2 + 26} rx={w / 2 + 26} ry="26" fill="#00000055" />
      <path d={`M${-w / 2} ${h / 2}h${w}v26q0 8-8 8h${-(w - 16)}q-8 0-8-8z`} fill={side} />
      <path d={`M${-w / 2 + 26} ${-h / 2}h${w - 52}L${w / 2} ${h / 2}h${-w}z`} fill={top} />
      <path d={`M${-w / 2} ${h / 2}h${w}`} stroke={trim} strokeWidth="5" />
    </g>
  );
}

function FireScene() {
  return (
    <>
      <defs>
        <linearGradient id="f-wall" x2="0" y2="1"><stop stopColor="#5b1a0e" /><stop offset="1" stopColor="#2a0b07" /></linearGradient>
        <linearGradient id="f-floor" x2="0" y2="1"><stop stopColor="#4a170d" /><stop offset="1" stopColor="#1d0806" /></linearGradient>
        <linearGradient id="f-copper" x2="1"><stop stopColor="#7a3616" /><stop offset=".35" stopColor="#e08a45" /><stop offset=".55" stopColor="#ffc486" /><stop offset="1" stopColor="#7a3616" /></linearGradient>
        <linearGradient id="f-steel" x2="0" y2="1"><stop stopColor="#8d7b72" /><stop offset="1" stopColor="#57483f" /></linearGradient>
        <linearGradient id="f-wood" x2="0" y2="1"><stop stopColor="#a8622c" /><stop offset="1" stopColor="#6d3817" /></linearGradient>
        <linearGradient id="f-flame" x2="0" y1="1" y2="0"><stop stopColor="#ff5a1f" /><stop offset=".55" stopColor="#ffb02e" /><stop offset="1" stopColor="#fff0a8" /></linearGradient>
        <radialGradient id="f-glow"><stop stopColor="#ffb347" stopOpacity=".5" /><stop offset="1" stopColor="#ff6a1f" stopOpacity="0" /></radialGradient>
        <pattern id="f-brick" width="80" height="44" patternUnits="userSpaceOnUse"><path d="M0 22H80M0 43H80M20 0V22M60 22V44" stroke="#2a0b07" strokeWidth="3" fill="none" /></pattern>
        <pattern id="f-tile" width="112" height="64" patternUnits="userSpaceOnUse"><path d="M0 32 28 0H84L112 32 84 64H28Z" stroke="#8f3416" strokeWidth="2" fill="none" /></pattern>
        <pattern id="f-beam" width="96" height="44" patternUnits="userSpaceOnUse">
          <path d="M0 0H96V44H0z" fill="#1d6b57" /><path d="M0 8H96M0 36H96" stroke="#f0c04a" strokeWidth="4" />
          <path d="M24 10 38 22 24 34 10 22z" fill="#c9281c" /><circle cx="24" cy="22" r="5" fill="#fff0c9" />
          <path d="M72 10 86 22 72 34 58 22z" fill="#214f90" /><circle cx="72" cy="22" r="5" fill="#f0c04a" />
        </pattern>
      </defs>
      <path d="M0 0H1600V270H0z" fill="url(#f-wall)" />
      <path d="M0 0H1600V270H0z" fill="url(#f-brick)" opacity=".55" />
      <path d="M0 262H1600V800H0z" fill="url(#f-floor)" />
      <path d="M0 262H1600V800H0z" fill="url(#f-tile)" opacity=".5" />

      {/* Hũ sành muối chua trên kệ trái */}
      <path d="M70 190H430V204H70z" fill="#7a431d" />
      {range(4).map((i) => (
        <g key={i} transform={`translate(${120 + i * 84} 190)`}>
          <path d="M-20 0C-44-18-42-56-20-66H20C42-56 44-18 20 0Z" fill={i % 2 ? "#4a2415" : "#5f2f19"} />
          <path d="M-26-66H26L18-80H-18z" fill="#33170d" />
          <path d="M-26-40C-28-28-24-14-16-8" stroke="#c98a5a" strokeWidth="4" fill="none" opacity=".6" />
        </g>
      ))}
      {/* Hộp gà mang về trên kệ phải */}
      <path d="M1170 190H1530V204H1170z" fill="#7a431d" />
      {range(5).map((i) => (
        <g key={i} transform={`translate(${1216 + (i % 4) * 80} ${i === 4 ? 136 : 190})`}>
          <path d="M-32 0-28-50H28L32 0z" fill="#f3e2c3" /><path d="M-32 0-30-22H30L32 0z" fill="#d5321f" /><path d="M-28-50-14-62H14L28-50z" fill="#fff3da" />
        </g>
      ))}

      {/* Chụp hút khói đồng và dãy lửa bếp chiên */}
      <path d="M690 40H910V92L1130 168V196H470V168L690 92z" fill="url(#f-copper)" />
      <path d="M470 172H1130" stroke="#5b270e" strokeWidth="6" />
      <ellipse cx="800" cy="250" rx="420" ry="110" fill="url(#f-glow)" />
      {range(11).map((i) => (
        <g key={i} transform={`translate(${520 + i * 56} 292) scale(${(0.62 + noise(i) * 0.35).toFixed(2)})`}>
          <path className="fx-flicker" style={{ animationDelay: `${(-noise(i, 3) * 2).toFixed(2)}s` }} d={FLAME} fill="url(#f-flame)" />
        </g>
      ))}
      <Lantern x={478} drop={16} />
      <Lantern x={1122} drop={16} />
      <path d="M0 0H1600V44H0z" fill="url(#f-beam)" />
      <path d="M0 44H1600" stroke="#1a0603" strokeWidth="6" />

      {/* Rãnh than hồng chia khu bếp và khu khách */}
      <ellipse cx="800" cy="508" rx="900" ry="60" fill="url(#f-glow)" opacity=".7" />
      <path d="M0 498H1600V524H0z" fill="#1a0603" />
      {range(46).map((i) => (
        <ellipse key={i} className="fx-ember" style={{ animationDelay: `${(-noise(i, 5) * 4).toFixed(2)}s` }} cx={18 + i * 35} cy={510 + (i % 3) * 2} rx={Math.round(13 + noise(i) * 7)} ry="7" fill={i % 3 ? "#ff6a1f" : "#ffb02e"} />
      ))}

      <Counter x={272} y={356} w={440} h={190} top="url(#f-steel)" side="#33251f" trim="#c9b7a8" />
      <Counter x={800} y={356} w={500} h={190} top="url(#f-steel)" side="#33251f" trim="#ffb02e" />
      <Counter x={1328} y={356} w={440} h={190} top="url(#f-steel)" side="#33251f" trim="#c9b7a8" />
      <Counter x={544} y={662} w={470} h={170} top="url(#f-wood)" side="#42200d" trim="#e0a05a" />
      <Counter x={1088} y={662} w={420} h={170} top="url(#f-wood)" side="#42200d" trim="#f0c04a" />

      {/* Tô gà rán ở góc trái, nồi lẩu ở góc phải */}
      <g transform="translate(128 704)">
        {[[-58, -44, -24], [0, -66, 8], [56, -42, 34]].map(([x, y, r]) => (
          <g key={x} transform={`translate(${x} ${y}) rotate(${r})`}>
            <path d="M-8-40h16v-34q0-10-8-10t-8 10z" fill="#fff1d6" />
            <path d="M0 46C-44 40-44-8-14-38Q0-48 14-38C44-8 44 40 0 46Z" fill="#d9751e" />
            <path d="M-20 4q10-22 22-26M4 24q16-6 20-22" stroke="#ffc46b" strokeWidth="6" fill="none" strokeLinecap="round" />
          </g>
        ))}
        <path d="M-122-18H122Q110 72 0 76T-122-18z" fill="#24130d" />
        <path d="M-122-18H122" stroke="#d5321f" strokeWidth="10" />
      </g>
      <g transform="translate(1468 690)">
        <ellipse cy="-20" rx="108" ry="30" fill="#e0421c" />
        <circle cx="-40" cy="-24" r="17" fill="#fff0d0" /><path d="M6-38h34v22H6z" fill="#fff6e6" />
        <path d="M-8-8q26-12 50-2" stroke="#57a34a" strokeWidth="9" strokeLinecap="round" fill="none" />
        <path d="M-118-22Q-112 74 0 78T118-22Q60 14 0 14T-118-22z" fill="#1c1210" />
        <path d="M-130-8h20M110-8h20" stroke="#1c1210" strokeWidth="18" strokeLinecap="round" />
      </g>
      <g className="fx fx-rise">
        {range(18).map((i) => (
          <circle key={i} cx={Math.round(40 + noise(i) * 1520)} cy="560" r={2 + (i % 4)} fill={i % 2 ? "#ffb02e" : "#ff7a2f"} style={{ animationDelay: `${(-noise(i, 4) * 9).toFixed(2)}s`, animationDuration: `${(6 + noise(i, 6) * 5).toFixed(2)}s` }} />
        ))}
      </g>
    </>
  );
}

/* ================= LEAN TALK – HEALTHY GARDEN ================= */

function Tree({ x, y, s, fruit, leaf }: { x: number; y: number; s: number; fruit: string; leaf: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cy="4" rx="70" ry="14" fill="#3f6b3322" />
      <path d="M-10 4C-4-40-8-60-4-90H8C6-60 4-40 14 4z" fill="#9a7350" />
      <path d="M-84-104C-104-150-62-186-30-178-12-214 46-208 52-172 92-170 102-118 74-96 50-72-58-70-84-104z" fill={leaf} />
      <path d="M-60-124C-62-152-30-166-14-160" stroke="#ffffff66" strokeWidth="9" strokeLinecap="round" fill="none" />
      {[[-46, -110], [-10, -138], [36, -118], [6, -98], [58, -138], [-34, -152]].map(([a, b]) => <circle key={`${a}${b}`} cx={a} cy={b} r="11" fill={fruit} />)}
    </g>
  );
}

function Island({ x, y, rx, ry, top = "#f6edd3", edge = "#c9b27e" }: { x: number; y: number; rx: number; ry: number; top?: string; edge?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cy="26" rx={rx + 10} ry={ry} fill="#3f6b3333" /><ellipse cy="14" rx={rx} ry={ry} fill={edge} /><ellipse rx={rx} ry={ry} fill={top} />
      <ellipse rx={rx - 16} ry={ry - 13} fill="none" stroke={edge} strokeWidth="2.5" strokeDasharray="3 12" strokeLinecap="round" />
    </g>
  );
}

const PATHS = "M272 380Q420 520 500 656M752 350Q690 520 500 650M752 350Q860 520 960 650M1328 462Q1180 620 960 660M500 664H960";

function GardenScene() {
  return (
    <>
      <defs>
        <linearGradient id="g-sky" x2="0" y2="1"><stop stopColor="#dff0e0" /><stop offset="1" stopColor="#fdf8e6" /></linearGradient>
        <linearGradient id="g-grass" x2="0" y2="1"><stop stopColor="#b7d58f" /><stop offset="1" stopColor="#86b268" /></linearGradient>
        <linearGradient id="g-bowl" x2="0" y2="1"><stop stopColor="#ffffff" /><stop offset="1" stopColor="#cfe0d6" /></linearGradient>
        <radialGradient id="g-sun"><stop stopColor="#fffbe0" /><stop offset="1" stopColor="#fffbe0" stopOpacity="0" /></radialGradient>
        <radialGradient id="g-flash"><stop stopColor="#ffffff" /><stop offset="1" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
        <pattern id="g-curtain" width="44" height="10" patternUnits="userSpaceOnUse"><path d="M0 0H22V10H0z" fill="#f7a8bd" /><path d="M22 0H44V10H22z" fill="#fcd3de" /></pattern>
      </defs>
      <path d="M0 0H1600V800H0z" fill="url(#g-sky)" />
      <circle cx="1010" cy="60" r="260" fill="url(#g-sun)" />

      {/* Nhà kính mái vòm */}
      <path d="M160 270V190Q800-210 1440 190V270z" fill="#ffffff59" />
      {range(9).map((i) => <path key={i} d={`M${160 + i * 160} 270V${Math.round(190 - 800 * (i / 8) * (1 - i / 8))}`} stroke="#8fb79b" strokeWidth="5" />)}
      <path d="M160 190Q800-210 1440 190M160 232H1440M240 150Q800-130 1360 150" stroke="#8fb79b" strokeWidth="6" fill="none" />
      <path d="M0 250Q130 176 280 226T560 222 840 214 1120 224 1380 214 1600 244V330H0z" fill="#7fae66" />
      <path d="M0 278Q200 226 420 262T860 252 1260 262 1600 270V350H0z" fill="#9cc47b" />
      <path d="M0 300Q400 268 800 284T1600 296V800H0z" fill="url(#g-grass)" />

      {/* Lối đi đá kem nối các khu */}
      <path d={PATHS} stroke="#f6edcf" strokeWidth="50" strokeLinecap="round" fill="none" />
      <path d={PATHS} stroke="#dccfa6" strokeWidth="32" strokeDasharray="4 34" strokeLinecap="round" fill="none" />
      <Tree x={92} y={330} s={1.15} leaf="#5f9a52" fruit="#f2683c" />
      <Tree x={380} y={284} s={0.85} leaf="#77ad5c" fruit="#e63f5c" />
      <Tree x={1086} y={290} s={0.9} leaf="#6aa35a" fruit="#f5b73b" />
      <Tree x={1540} y={330} s={1.1} leaf="#5f9a52" fruit="#5068b8" />

      {/* Tô sữa chua Hy Lạp khổng lồ */}
      <g transform="translate(752 214)">
        <path d="M-190-26Q-170-86-90-84-70-140 0-176 62-140 78-88 176-90 190-26z" fill="#fffdf6" />
        <path d="M-96-70Q0-22 96-74M-58-110Q0-74 52-112" stroke="#e6ddc4" strokeWidth="8" strokeLinecap="round" fill="none" />
        <path d="M-128-84c-26-30 8-60 26-34 18-26 52 4 26 34l-26 26z" fill="#e63f5c" />
        <path d="M-114-126l12 14 12-14" stroke="#4f8b45" strokeWidth="8" fill="none" strokeLinecap="round" />
        {[[104, -98], [130, -84], [112, -70], [82, -84]].map(([a, b]) => <circle key={a} cx={a} cy={b} r="15" fill="#46599f" stroke="#7f90cf" strokeWidth="3" />)}
        <path d="M150-60 250-176" stroke="#c79a5e" strokeWidth="14" strokeLinecap="round" />
        <path d="M-206-30H206Q190 74 0 76T-206-30z" fill="url(#g-bowl)" />
        <path d="M-190 4Q0 48 190 4" stroke="#7fae66" strokeWidth="10" fill="none" />
      </g>

      {/* Buồng chụp ảnh */}
      <g transform="translate(1328 178)">
        <path d="M-158-70H158V190H-158z" fill="#fff4f6" /><path d="M-176-104H176L158-58H-158z" fill="#ee8fa9" />
        <path d="M-136-34H30V190H-136z" fill="#5d3b48" /><path d="M-136-34H30V132Q-10 150-52 132T-136 132z" fill="url(#g-curtain)" />
        <circle cx="94" cy="20" r="36" fill="#5d3b48" /><circle cx="94" cy="20" r="21" fill="#a8d4dc" /><circle cx="87" cy="12" r="7" fill="#fff" />
        <path d="M66 78H122V112H66z" fill="#ee8fa9" />
        {range(8).map((i) => <circle key={i} cx={-150 + i * 43} cy="-81" r="8" fill="#fff6cf" />)}
        <circle className="fx fx-flash" cx="94" cy="20" r="150" fill="url(#g-flash)" />
      </g>

      <Island x={272} y={376} rx={236} ry={118} top="#fffaf0" edge="#d9c9a4" />
      <Island x={752} y={362} rx={262} ry={118} top="#fffdf8" edge="#cfdcbb" />
      <Island x={1344} y={470} rx={236} ry={118} top="#fff1f4" edge="#eeb3c3" />
      <Island x={496} y={670} rx={226} ry={104} />
      <Island x={960} y={670} rx={226} ry={104} />

      {/* Sọt trái cây và hoa cận cảnh */}
      <g transform="translate(120 700)">
        <circle cx="-46" cy="-34" r="32" fill="#f59a34" /><circle cx="12" cy="-46" r="34" fill="#e4503f" /><circle cx="64" cy="-32" r="30" fill="#a6c84d" />
        <path d="M12-78q4-18 20-22" stroke="#5c7d3a" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path d="M-104-26H110L92 70H-86z" fill="#c08d55" /><path d="M-98 4H104M-92 36H98" stroke="#8f6335" strokeWidth="7" />
      </g>
      {range(7).map((i) => (
        <g key={i} transform={`translate(${1250 + i * 48} ${Math.round(690 + noise(i) * 46)})`}>
          {range(5).map((k) => <circle key={k} cx={Math.round(Math.cos(k * 1.257) * 13)} cy={Math.round(Math.sin(k * 1.257) * 13)} r="10" fill={i % 2 ? "#fff" : "#f7a8bd"} />)}
          <circle r="8" fill="#f5c542" />
        </g>
      ))}
      <g className="fx-fall">
        {range(14).map((i) => (
          <g key={i} transform={`translate(${Math.round(60 + noise(i) * 1500)} 0)`}>
            <path className="fx" d="M0 0C10-14 28-14 36 0 28 12 10 12 0 0Z" fill={i % 3 ? "#5f9a52" : "#f7a8bd"} style={{ animationDelay: `${(-noise(i, 4) * 16).toFixed(2)}s`, animationDuration: `${(13 + noise(i, 2) * 8).toFixed(2)}s` }} />
          </g>
        ))}
      </g>
    </>
  );
}

/* ================= NET TALK – CYBER ARENA ================= */

const LINKS = ["M800 272V624", "M800 272 304 480", "M800 272 1296 480", "M304 480 800 624", "M1296 480 800 624"];
const PADS: [number, number, number, string][] = [[800, 272, 290, "#ff4fd8"], [304, 480, 270, "#22d3ff"], [1296, 480, 270, "#22d3ff"], [800, 624, 270, "#8b5cff"]];

function CyberScene() {
  return (
    <>
      <defs>
        <linearGradient id="c-bg" x2="0" y2="1"><stop stopColor="#0a0a2e" /><stop offset="1" stopColor="#1b0f45" /></linearGradient>
        <linearGradient id="c-floor" x2="0" y2="1"><stop stopColor="#1c1256" /><stop offset="1" stopColor="#070619" /></linearGradient>
        <linearGradient id="c-rgb" gradientUnits="userSpaceOnUse" x1="460" x2="1140"><stop stopColor="#22d3ff" /><stop offset=".5" stopColor="#8b5cff" /><stop offset="1" stopColor="#ff4fd8" /></linearGradient>
        <radialGradient id="c-glow"><stop stopColor="#5b6bff" stopOpacity=".6" /><stop offset="1" stopColor="#5b6bff" stopOpacity="0" /></radialGradient>
      </defs>
      <path d="M0 0H1600V270H0z" fill="url(#c-bg)" />
      <path d="M0 250H1600V800H0z" fill="url(#c-floor)" />

      {/* Lưới sàn phối cảnh */}
      <g stroke="#4c5bff" strokeWidth="1.6" opacity=".38">
        {range(25).map((i) => <path key={i} d={`M${800 + (i - 12) * 62} 250 ${800 + (i - 12) * 250} 800`} />)}
        {range(9).map((i) => <path key={i} d={`M0 ${250 + Math.round(i ** 1.75 * 12)}H1600`} />)}
      </g>

      {/* Tủ máy chủ hai bên */}
      {[30, 138, 246, 354, 1154, 1262, 1370, 1478].map((x, n) => (
        <g key={x} transform={`translate(${x} 36)`}>
          <path d="M0 0H92V226H0z" fill="#100d33" stroke="#3a38a0" strokeWidth="3" />
          {range(7).map((r) => (
            <g key={r}>
              <path d={`M10 ${14 + r * 30}H82v20H10z`} fill="#1c1856" />
              <circle className="fx-blink" style={{ animationDelay: `${(-noise(n * 7 + r) * 5).toFixed(2)}s` }} cx="20" cy={24 + r * 30} r="4" fill={r % 3 ? "#22d3ff" : "#ff4fd8"} />
              <path d={`M32 ${24 + r * 30}H${Math.round(48 + noise(n + r, 3) * 28)}`} stroke="#5a55d0" strokeWidth="4" />
            </g>
          ))}
        </g>
      ))}

      {/* Màn hình thi đấu trung tâm */}
      <ellipse cx="800" cy="160" rx="460" ry="190" fill="url(#c-glow)" />
      <path d="M520 20H1080L1124 64V140L1080 184H520L476 140V64z" fill="#0c0a2c" stroke="url(#c-rgb)" strokeWidth="6" />
      <path d="M506 132 580 96 640 118 716 62 778 108 846 74 920 124 984 84 1094 110" stroke="url(#c-rgb)" strokeWidth="6" fill="none" strokeLinejoin="round" />
      <path d="M506 152H1094" stroke="#3a38a0" strokeWidth="3" strokeDasharray="14 10" />

      {/* Đường truyền năng lượng giữa các khu */}
      {LINKS.map((d) => (
        <g key={d} fill="none">
          <path d={d} stroke="#1a1658" strokeWidth="20" /><path d={d} stroke="#6a5cff" strokeWidth="3" />
          <path className="fx fx-pulse" d={d} stroke="#7df0ff" strokeWidth="7" strokeLinecap="round" />
        </g>
      ))}
      {PADS.map(([x, y, r, c]) => (
        <g key={`${x}-${y}`}>
          <polygon points={hexPoints(x, y + 22, r, 0.52)} fill="#05041a" />
          <polygon points={hexPoints(x, y, r, 0.52)} fill="#17124a" stroke={c} strokeWidth="5" />
          <polygon points={hexPoints(x, y, r - 24, 0.52)} fill="none" stroke={c} strokeWidth="1.5" opacity=".5" />
        </g>
      ))}

      {/* Dàn máy chơi game cận cảnh */}
      {[[170, 1], [1430, -1]].map(([x, s]) => (
        <g key={x} transform={`translate(${x} 715) scale(${s} 1)`}>
          {[-82, 42].map((m) => (
            <g key={m} transform={`translate(${m} 0)`}>
              <path d="M-56-92H56V-18H-56z" fill="#05041a" stroke="#3a38a0" strokeWidth="5" />
              <path d="M-46-82H46V-28H-46z" fill={m < 0 ? "#123a7a" : "#4a1f7d"} />
              <path d="M-34-42l20-22 16 14 26-24" stroke={m < 0 ? "#22d3ff" : "#ff4fd8"} strokeWidth="5" fill="none" />
              <path d="M-8-18H8V0H-8z" fill="#05041a" />
            </g>
          ))}
          <path d="M-164 0H120L136 18H-164z" fill="#241d6b" /><path d="M-164 18H136V85H-164z" fill="#0c0a2c" />
          <path className="fx-hue" d="M-164 20H136" stroke="#22d3ff" strokeWidth="6" />
        </g>
      ))}
    </>
  );
}

const SCENES: Record<ArenaId, () => React.ReactNode> = { fire: FireScene, garden: GardenScene, cyber: CyberScene };

export function Scene({ id }: { id: ArenaId }) {
  const Art = SCENES[id];
  return <svg className="tac-scene" viewBox="0 0 1600 800" aria-hidden focusable="false"><Art /></svg>;
}
