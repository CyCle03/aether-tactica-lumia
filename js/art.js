// Aether Tactica — Original Vector Card Artwork Renderer (100% Self-Contained SVG)

const CardArt = (() => {
  const PALETTE = {
    fire:   { c1: '#450a0a', c2: '#b91c1c', glow: '#f97316' },
    water:  { c1: '#082f49', c2: '#0369a1', glow: '#38bdf8' },
    forest: { c1: '#052e16', c2: '#15803d', glow: '#4ade80' },
    light:  { c1: '#422006', c2: '#b45309', glow: '#fde047' },
    dark:   { c1: '#2e1065', c2: '#6b21a8', glow: '#c084fc' },
  };

  function pickArchetype(card) {
    const id = card.id;
    if (card.type === 'trap') return 'trap';
    if (card.type === 'magic') return 'magic';
    if (id.includes('dragon') || id.includes('ifrit')) return 'dragon';
    if (id.includes('wf_') || id.includes('wolf') || id.includes('hound') || id.includes('kerberos')) return 'wolf';
    if (id.includes('dn_') || id.includes('tyrano')) return 'dino';
    if (id.includes('orc') || id.includes('goblin') || id.includes('balrog')) return 'warrior';
    if (id.includes('angel') || id.includes('valkyrie') || id.includes('gabriel') || id.includes('michael') || id.includes('zeus')) return 'angel';
    if (id.includes('osiris') || id.includes('isis') || id.includes('sphinx')) return 'egypt';
    if (id.includes('skeleton') || id.includes('lich') || id.includes('death') || id.includes('vampire') || id.includes('bat') || id.includes('succubus')) return 'undead';
    if (id.includes('golem') || id.includes('treant') || id.includes('ancient') || id.includes('paladin') || id.includes('luminous')) return 'shield';
    if (id.includes('kraken') || id.includes('poseidon') || id.includes('mer') || id.includes('slime')) return 'ocean';
    return 'creature';
  }

  function motifSvg(kind, glow) {
    switch (kind) {
      case 'dragon':
        return `<path d="M18 52 C24 28, 36 16, 50 18 C64 16, 76 28, 82 52 C70 44, 62 46, 50 62 C38 46, 30 44, 18 52 Z" fill="${glow}" fill-opacity="0.88"/>
                <circle cx="42" cy="36" r="3" fill="#fff"/><circle cx="58" cy="36" r="3" fill="#fff"/>`;
      case 'wolf':
        return `<path d="M26 56 L30 22 L42 34 L50 28 L58 34 L70 22 L74 56 L50 68 Z" fill="${glow}" fill-opacity="0.88"/>
                <polygon points="40,42 45,45 40,48" fill="#0f172a"/><polygon points="60,42 55,45 60,48" fill="#0f172a"/>`;
      case 'dino':
        return `<path d="M24 58 C26 30, 44 18, 66 22 L76 34 L62 38 L74 46 L56 54 L60 66 L32 66 Z" fill="${glow}" fill-opacity="0.9"/>
                <circle cx="56" cy="29" r="3" fill="#0f172a"/>`;
      case 'angel':
        return `<path d="M50 16 L60 36 L82 28 L66 50 L74 64 L50 56 L26 64 L34 50 L18 28 L40 36 Z" fill="${glow}" fill-opacity="0.9"/>
                <circle cx="50" cy="38" r="7" fill="#fff" fill-opacity="0.85"/>`;
      case 'egypt':
        return `<polygon points="50,16 78,62 22,62" fill="${glow}" fill-opacity="0.85"/>
                <ellipse cx="50" cy="44" rx="12" ry="7" fill="#0f172a"/><circle cx="50" cy="44" r="4" fill="#fde047"/>`;
      case 'undead':
        return `<circle cx="50" cy="38" r="18" fill="${glow}" fill-opacity="0.88"/>
                <rect x="40" y="52" width="20" height="12" rx="3" fill="${glow}" fill-opacity="0.88"/>
                <circle cx="43" cy="38" r="4" fill="#0f172a"/><circle cx="57" cy="38" r="4" fill="#0f172a"/>`;
      case 'warrior':
        return `<path d="M32 60 L40 26 L50 18 L60 26 L68 60 L50 52 Z" fill="${glow}" fill-opacity="0.88"/>
                <rect x="46" y="14" width="8" height="48" rx="2" fill="#fff" fill-opacity="0.7"/>`;
      case 'shield':
        return `<path d="M28 20 L50 14 L72 20 L70 46 C68 58, 58 64, 50 68 C42 64, 32 58, 30 46 Z" fill="${glow}" fill-opacity="0.88"/>
                <path d="M50 22 L50 60 M36 38 L64 38" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>`;
      case 'ocean':
        return `<path d="M18 46 Q34 22 50 42 T82 40 Q68 66 50 58 T18 46 Z" fill="${glow}" fill-opacity="0.88"/>
                <circle cx="50" cy="32" r="8" fill="#fff" fill-opacity="0.7"/>`;
      case 'magic':
        return `<circle cx="50" cy="40" r="22" fill="none" stroke="${glow}" stroke-width="3.5" stroke-dasharray="6 4"/>
                <polygon points="50,18 57,34 74,40 57,46 50,62 43,46 26,40 43,34" fill="${glow}" fill-opacity="0.92"/>`;
      case 'trap':
        return `<polygon points="50,14 78,40 50,66 22,40" fill="none" stroke="${glow}" stroke-width="4"/>
                <circle cx="50" cy="40" r="10" fill="${glow}" fill-opacity="0.9"/>
                <circle cx="50" cy="40" r="4" fill="#0f172a"/>`;
      default:
        return `<circle cx="50" cy="40" r="20" fill="${glow}" fill-opacity="0.85"/>
                <polygon points="50,24 62,48 38,48" fill="#0f172a" fill-opacity="0.5"/>`;
    }
  }

  function renderSvg(card) {
    const pal = PALETTE[card.element] || PALETTE.fire;
    const kind = pickArchetype(card);
    const gid = `g_${card.id}_${Math.floor(Math.random() * 9999)}`;
    return `<svg class="card-svg-art" viewBox="0 0 100 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="${gid}" cx="50%" cy="40%" r="65%">
          <stop offset="0%" stop-color="${pal.c2}"/>
          <stop offset="100%" stop-color="${pal.c1}"/>
        </radialGradient>
      </defs>
      <rect width="100" height="80" fill="url(#${gid})"/>
      <circle cx="50" cy="40" r="30" fill="${pal.glow}" fill-opacity="0.14"/>
      ${motifSvg(kind, pal.glow)}
    </svg>`;
  }

  return { renderSvg };
})();
