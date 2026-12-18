/** Chibi 2D vẽ bằng SVG từ lựa chọn của nhân viên. Không dùng ảnh ngoài nên nhẹ và nét ở mọi cỡ. */
import type { ChibiConfig } from "@/domain/chibi";

const SKIN = { light: ["#ffe3d1", "#f7b8a4"], warm: ["#f8cfae", "#ea9f80"], tan: ["#dba679", "#c27b55"], deep: ["#a06a45", "#834c30"] } as const;
const HAIR = { black: "#2b2733", brown: "#5b3a29", chestnut: "#9a4f2c", blonde: "#f2c14e", pink: "#f58fb4", blue: "#4d8df0", mint: "#5fcfb0", silver: "#c3c9d6" } as const;
const CLOTH = { red: "#e2483d", orange: "#f28a2e", yellow: "#f5c431", green: "#3fa663", blue: "#3f8ae0", purple: "#8a5fd6", pink: "#ef7fa8", navy: "#33457d" } as const;
const INK = "#2a2030";
const dark = (c: string, n = 25) => `color-mix(in srgb, ${c}, #140a20 ${n}%)`;

function BackHair({ hair, color }: { hair: ChibiConfig["hair"]; color: string }) {
  const c = dark(color, 18);
  if (hair === "long") return <path d="M18 42C14 62 14 78 20 90C30 94 70 94 80 90C86 78 86 62 82 42Z" fill={c} />;
  if (hair === "bob") return <path d="M17 42C13 58 14 68 20 75C32 79 68 79 80 75C86 68 87 58 83 42Z" fill={c} />;
  if (hair === "ponytail") return <path d="M72 22C94 18 99 44 90 70C87 77 80 74 81 66C83 52 80 40 70 34Z" fill={c} />;
  if (hair === "buns") return <g fill={color}><circle cx="23" cy="19" r="11" /><circle cx="77" cy="19" r="11" /><path d="M17 22q6 5 12 0M71 22q6 5 12 0" stroke={c} strokeWidth="2" fill="none" /></g>;
  return null;
}

function FrontHair({ hair, color }: { hair: ChibiConfig["hair"]; color: string }) {
  const shine = <path d="M31 31C38 26 50 25 58 27" stroke="#fff" strokeOpacity="0.4" strokeWidth="3" strokeLinecap="round" fill="none" />;
  if (hair === "spiky") {
    return <g><path d="M18 50C14 38 17 30 20 27L15 18L27 20L28 8L39 15L47 3L54 14L67 6L68 18L82 14L79 26C85 33 85 42 82 50C80 42 76 37 72 35L64 41L58 33L48 41L41 33L31 41L27 36C22 40 19 45 18 50Z" fill={color} />{shine}</g>;
  }
  if (hair === "short") {
    return <g><path d="M18 50C11 12 89 12 82 50C80 42 77 37 73 33C60 38 44 35 36 27C35 35 24 38 18 50Z" fill={color} />{shine}</g>;
  }
  if (hair === "bob") {
    return <g><path d="M17 60C8 10 92 10 83 60C79 56 78 46 77 39C60 43 40 43 23 39C22 46 21 56 17 60Z" fill={color} />{shine}</g>;
  }
  return <g><path d="M17 56C9 10 91 10 83 56C80 46 76 39 70 34C64 41 56 41 50 33C44 41 36 41 30 34C24 39 20 46 17 56Z" fill={color} />{shine}</g>;
}

function Eyes({ eyes }: { eyes: ChibiConfig["eyes"] }) {
  const at = [37, 63];
  if (eyes === "happy") return <path d="M31 54q6-8 12 0M57 54q6-8 12 0" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />;
  if (eyes === "sleepy") return <g>{at.map((x) => <g key={x}><path d={`M${x - 6} 52h12`} stroke={INK} strokeWidth="3" strokeLinecap="round" /><path d={`M${x - 4} 53a4 5 0 0 0 8 0z`} fill={INK} /></g>)}</g>;
  return (
    <g>
      {at.map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="52" rx="5" ry="6.6" fill={INK} />
          <circle cx={x + 1.8} cy="49" r="2.1" fill="#fff" />
          {eyes === "sparkle" && <><circle cx={x - 1.8} cy="55" r="1.5" fill="#fff" /><path d={`M${x - 6} 45.5q6-4 12 0`} stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" /></>}
        </g>
      ))}
    </g>
  );
}

const MOUTH = {
  smile: <path d="M45 62q5 5 10 0" stroke={INK} strokeWidth="2.4" strokeLinecap="round" fill="none" />,
  grin: <path d="M43 61h14q-1 8-7 8t-7-8z" fill="#9b2c3c" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />,
  cat: <path d="M43 62q3.5 4 7 0q3.5 4 7 0" stroke={INK} strokeWidth="2.2" strokeLinecap="round" fill="none" />,
};

function Body({ outfit, cloth, skin }: { outfit: ChibiConfig["outfit"]; cloth: string; skin: string }) {
  const inner = "#fdf8f2";
  const sleeve = outfit === "overalls" ? inner : cloth;
  const shade = dark(cloth);
  return (
    <g>
      <path d="M36 100h12v14H35zM52 100h12l1 14H52z" fill={outfit === "overalls" ? cloth : "#3c4260"} />
      <path d="M32 118q0-7 8-7h8v7zM68 118q0-7-8-7h-8v7z" fill="#fff" stroke={INK} strokeOpacity="0.25" />
      <path d="M35 82Q27 88 25 97M65 82Q73 88 75 97" stroke={sleeve} strokeWidth="10" strokeLinecap="round" fill="none" />
      <circle cx="24" cy="99" r="4.6" fill={skin} /><circle cx="76" cy="99" r="4.6" fill={skin} />
      {outfit === "hoodie" && <ellipse cx="50" cy="77" rx="21" ry="7" fill={shade} />}
      <path d="M33 80Q34 74 50 74T67 80L69 103Q50 108 31 103Z" fill={sleeve} />
      {outfit === "tee" && <path d="M43 75q7 6 14 0" stroke={shade} strokeWidth="2.4" fill="none" />}
      {outfit === "hoodie" && <><path d="M41 92h18l3 9H38z" fill={shade} /><path d="M46 78v8M54 78v8" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" /></>}
      {outfit === "overalls" && <><path d="M38 86h24l6 17Q50 108 32 103Z" fill={cloth} /><path d="M39 76l1 12M61 76l-1 12" stroke={cloth} strokeWidth="4" /><circle cx="40" cy="88" r="1.8" fill="#ffe08a" /><circle cx="60" cy="88" r="1.8" fill="#ffe08a" /><path d="M44 92h12v6H44z" fill={shade} /></>}
      {outfit === "jacket" && <><path d="M44 75h12l3 30H41z" fill={inner} /><path d="M44 75l-3 30M56 75l3 30" stroke={shade} strokeWidth="2.2" /></>}
      {outfit === "sweater" && <><path d="M42 76q8 5 16 0" stroke="#fff" strokeWidth="4" fill="none" /><path d="M32.5 88Q50 93 67.5 88M32 95Q50 100 68 95" stroke="#fff" strokeOpacity="0.75" strokeWidth="2.6" fill="none" /></>}
    </g>
  );
}

function Accessory({ kind, color }: { kind: ChibiConfig["accessory"]; color: string }) {
  switch (kind) {
    case "cap": return <g><path d="M19 34C18 6 82 6 81 34Q50 25 19 34Z" fill={color} /><path d="M17 35Q50 22 83 35Q88 39 80 40Q50 31 20 40Q12 39 17 35Z" fill={dark(color)} /><circle cx="50" cy="12.5" r="2.6" fill={dark(color)} /></g>;
    case "beanie": return <g><path d="M18 34C17 2 83 2 82 34Z" fill={color} /><path d="M16 29Q50 20 84 29v9Q50 29 16 38Z" fill={dark(color, 15)} /><circle cx="50" cy="8" r="6" fill="#fff" /></g>;
    case "headphones": return <g><path d="M17 48C12 9 88 9 83 48" stroke="#2f3346" strokeWidth="5" fill="none" /><rect x="11" y="42" width="11" height="19" rx="5.5" fill={color} /><rect x="78" y="42" width="11" height="19" rx="5.5" fill={color} /></g>;
    case "glasses": return <g fill="#ffffff33" stroke="#2f3346" strokeWidth="2.4"><circle cx="37" cy="52" r="9" /><circle cx="63" cy="52" r="9" /><path d="M46 51q4-2 8 0" fill="none" /></g>;
    case "bow": return <g transform="translate(0 6)" fill={color} stroke={dark(color)} strokeWidth="1.4" strokeLinejoin="round"><path d="M70 20L56 11Q53 20 57 29ZM70 20L84 11Q87 20 83 29Z" /><circle cx="70" cy="20" r="4.2" /></g>;
    case "sprout": return <g><path d="M50 24V7" stroke="#3b8a4b" strokeWidth="2.6" strokeLinecap="round" /><path d="M50 8Q38 8 37-1Q48-2 50 8ZM50 8Q62 8 63-1Q52-2 50 8Z" fill="#6cc46f" /></g>;
    default: return null;
  }
}

export function Chibi({ config, title, className }: { config: ChibiConfig; title?: string; className?: string }) {
  const [skin, blush] = SKIN[config.skin];
  const hair = HAIR[config.hairColor];
  const cloth = CLOTH[config.outfitColor];
  return (
    <svg viewBox="0 -4 100 124" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <BackHair hair={config.hair} color={hair} />
      <Body outfit={config.outfit} cloth={cloth} skin={skin} />
      <ellipse cx="19" cy="52" rx="5" ry="6" fill={skin} /><ellipse cx="81" cy="52" rx="5" ry="6" fill={skin} />
      <path d="M19 46C19 18 81 18 81 46C81 66 68 76 50 76S19 66 19 46Z" fill={skin} />
      <ellipse cx="30" cy="61" rx="5" ry="3" fill={blush} opacity="0.75" /><ellipse cx="70" cy="61" rx="5" ry="3" fill={blush} opacity="0.75" />
      <Eyes eyes={config.eyes} />
      {MOUTH[config.mouth]}
      <FrontHair hair={config.hair} color={hair} />
      <Accessory kind={config.accessory} color={cloth} />
    </svg>
  );
}
export const CHIBI_SWATCH: Partial<Record<keyof ChibiConfig, Record<string, string>>> = {
  skin: Object.fromEntries(Object.entries(SKIN).map(([k, v]) => [k, v[0]])), hairColor: HAIR, outfitColor: CLOTH,
};
