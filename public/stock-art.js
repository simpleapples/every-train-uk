// Side views of British trains, drawn from each class's real proportions
// (metres) rather than from pictures: a nose profile, the car's length and
// height, where its doors are, its windows, bogies and roof equipment, in its
// operator's colours. One function, drawTrain(), makes an SVG string.

(function (root) {
  const GLASS = '#4a5867';
  const GLASS_LIT = '#7a8898';
  const UNDER = '#262b31';
  const WHEEL = '#383e45';

  // ---- Noses: the cab end, front at x = 0, roof at y = 0, body bottom at y = h ----
  // shape: the whole car outline; screen: the windscreen; front: what is
  // painted the warning colour; cab: metres of the car the cab takes up.
  const tail = (L, h, r = 0.15) => `L${L - r},0 Q${L},0 ${L},${r} L${L},${h}`;
  const NOSES = {
    // Electrostar (357, 375-379, 387): a near-upright face, rounded over the top.
    electrostar: {
      cab: 1.5,
      shape: (L, h) => `M1.3,0 ${tail(L, h)} L0.3,${h} Q0.03,${h} 0.04,${h - 0.3} L0.12,1.45 L0.32,0.5 Q0.45,0 1.3,0 Z`,
      screen: 'M1.2,0.3 L0.52,0.3 Q0.4,0.33 0.37,0.48 L0.19,1.38 L1.2,1.38 Z',
      front: (h) => `M0,1.38 L0.85,1.38 L0.85,${h} L0,${h} Z`,
      light: [0.3, 2.05],
    },
    // Networker (165, 166, 465, 466): flat panels, raked back above the windscreen.
    networker: {
      cab: 1.3,
      shape: (L, h) => `M1.2,0 ${tail(L, h)} L0.15,${h} L0.04,${h - 0.1} L0.1,1.5 L0.3,0.5 L0.6,0 Z`,
      screen: 'M1.1,0.3 L0.66,0.3 L0.42,0.62 L0.24,1.42 L1.1,1.42 Z',
      front: (h) => `M0,1.42 L0.8,1.42 L0.8,${h} L0,${h} Z`,
      light: [0.25, 2.1],
    },
    // Desiro UK (185, 350, 360, 380, 450): a rounded brow over a deep screen, gangway in the face.
    desiro: {
      cab: 1.9,
      shape: (L, h) => `M1.9,0 ${tail(L, h)} L0.4,${h} Q0.06,${h} 0.04,${h - 0.25} C0.02,2.2 0.08,1.9 0.15,1.6 L0.3,0.8 C0.42,0.28 0.95,0 1.9,0 Z`,
      screen: 'M1.75,0.3 C1.15,0.3 0.72,0.45 0.57,0.88 L0.42,1.5 L1.75,1.5 Z',
      front: (h) => `M0,1.5 L1.1,1.5 L1.0,${h} L0,${h} Z`,
      light: [0.3, 2.1],
      mask: '#1a1f24',
    },
    // Desiro 444: the same family, streamlined for the main line.
    desiro444: {
      cab: 3.1,
      shape: (L, h) => `M3.2,0 ${tail(L, h)} L0.45,${h} Q0.08,${h} 0.05,${h - 0.2} C0.02,2.25 0.12,1.85 0.35,1.35 C0.7,0.55 1.6,0 3.2,0 Z`,
      screen: 'M3.0,0.26 C2.1,0.28 1.35,0.58 0.98,1.2 L2.6,1.26 Z',
      front: (h) => `M0,1.3 C0.4,1.3 1.0,1.3 1.6,1.3 L1.4,${h} L0,${h} Z`,
      light: [0.4, 2.0],
      mask: '#1a1f24',
    },
    // Desiro City (700, 707, 717): a tall flat face with a big screen.
    desiroCity: {
      cab: 1.6,
      shape: (L, h) => `M1.5,0 ${tail(L, h)} L0.3,${h} Q0.05,${h} 0.07,${h - 0.25} L0.2,1.55 L0.48,0.38 Q0.58,0 1.5,0 Z`,
      screen: 'M1.38,0.3 L0.66,0.3 Q0.55,0.33 0.52,0.46 L0.27,1.52 L1.38,1.52 Z',
      front: (h) => `M0,1.55 L1.0,1.55 L1.0,${h} L0,${h} Z`,
      light: [0.3, 2.05],
      mask: '#1a1f24',
    },
    // A unit whose class isn't known: a plain modern cab, upright with a slight rake.
    plain: {
      cab: 1.4,
      shape: (L, h) => `M1.25,0 ${tail(L, h)} L0.25,${h} Q0.04,${h} 0.05,${h - 0.25} L0.12,1.5 L0.34,0.45 Q0.45,0 1.25,0 Z`,
      screen: 'M1.12,0.3 L0.55,0.3 Q0.45,0.33 0.42,0.46 L0.22,1.42 L1.12,1.42 Z',
      front: (h) => `M0,1.42 L0.85,1.42 L0.85,${h} L0,${h} Z`,
      light: [0.3, 2.05],
    },
    // A high-speed train whose class isn't known: a long smooth nose.
    plainFast: {
      cab: 3.0,
      shape: (L, h) => `M3.0,0 ${tail(L, h)} L0.4,${h} Q0.06,${h} 0.05,${h - 0.2} C0.03,2.2 0.14,1.75 0.42,1.3 C0.85,0.55 1.75,0 3.0,0 Z`,
      screen: 'M2.85,0.28 C2.0,0.3 1.38,0.6 1.02,1.15 L2.55,1.2 Z',
      front: (h) => `M0,1.3 C0.45,1.3 1.0,1.3 1.5,1.3 L1.35,${h} L0,${h} Z`,
      light: [0.4, 2.0],
      mask: '#1a1f24',
    },
    // Aventra (345, 701, 710, 720, 730): a smooth forward-leaning nose.
    aventra: {
      cab: 2.3,
      shape: (L, h) => `M2.4,0 ${tail(L, h)} L0.35,${h} Q0.06,${h} 0.05,${h - 0.15} C0.05,2.3 0.12,2.0 0.25,1.7 L0.6,0.9 C0.9,0.3 1.4,0 2.4,0 Z`,
      screen: 'M2.2,0.28 C1.5,0.3 1.05,0.45 0.82,0.85 L0.45,1.6 L2.1,1.6 Z',
      front: (h) => `M0,1.6 L1.3,1.6 L1.2,${h} L0,${h} Z`,
      light: [0.3, 2.15],
      mask: '#1a1f24',
    },
    // AT200 (385).
    at200: {
      cab: 2.1,
      shape: (L, h) => `M2.2,0 ${tail(L, h)} L0.3,${h} Q0.02,${h} 0.06,${h - 0.3} L0.4,1.1 C0.6,0.4 1.2,0 2.2,0 Z`,
      screen: 'M2.0,0.28 C1.4,0.3 0.92,0.5 0.72,0.95 L0.48,1.55 L1.9,1.55 Z',
      front: (h) => `M0,1.55 L1.2,1.55 L1.1,${h} L0,${h} Z`,
      light: [0.35, 2.1],
      mask: '#1a1f24',
    },
    // AT300 (800-810): a long nose that drops to a low point.
    at300: {
      cab: 4.4,
      shape: (L, h) => `M4.5,0 ${tail(L, h)} L0.5,${h} Q0.1,${h} 0.05,${h - 0.2} C0,2.3 0.2,2.0 0.6,1.6 C1.4,0.7 2.8,0 4.5,0 Z`,
      screen: 'M4.3,0.22 C3.3,0.25 2.4,0.55 1.9,1.0 L3.5,1.05 Z',
      front: (h) => `M0,1.25 C0.6,1.25 1.4,1.2 2.2,1.15 L1.6,${h} L0,${h} Z`,
      light: [0.5, 2.15],
      mask: '#1a1f24',
    },
    // Pendolino (390).
    pendolino: {
      cab: 5,
      shape: (L, h) => `M5,0 ${tail(L, h)} L0.5,${h} Q0.1,${h} 0.05,${h - 0.15} C0,2.35 0.1,2.1 0.35,1.75 C1.1,0.75 3,0 5,0 Z`,
      screen: 'M4.7,0.22 C3.4,0.24 2.2,0.6 1.45,1.2 L3.6,1.2 Z',
      front: (h) => `M0,1.2 L2.6,1.2 C1.7,1.6 1.0,2.1 0.9,${h} L0,${h} Z`,
      light: [0.45, 2.05],
    },
    // Javelin (395) and Eurostar e320 (374): long and low.
    javelin: {
      cab: 4.8,
      shape: (L, h) => `M4.8,0 ${tail(L, h)} L0.5,${h} Q0.1,${h} 0.05,${h - 0.15} Q0,2.35 0.4,1.9 C1.2,1.0 3.0,0.05 4.8,0 Z`,
      screen: 'M4.4,0.22 C3.4,0.3 2.5,0.65 2.0,1.05 L3.6,1.05 Z',
      front: (h) => `M0,1.3 L2.0,1.25 L1.5,${h} L0,${h} Z`,
      light: [0.45, 2.1],
      mask: '#1a1f24',
    },
    // Voyager and Meridian (220, 221, 222).
    voyager: {
      cab: 3.3,
      shape: (L, h) => `M3.4,0 ${tail(L, h)} L0.4,${h} Q0.1,${h} 0.05,${h - 0.2} C0,2.2 0.2,1.8 0.5,1.3 C1.0,0.5 2.0,0 3.4,0 Z`,
      screen: 'M3.2,0.25 C2.4,0.28 1.6,0.6 1.2,1.05 L2.8,1.1 Z',
      front: (h) => `M0,1.15 L2.0,1.15 L1.4,${h} L0,${h} Z`,
      light: [0.4, 2.05],
    },
    // HST power car (43).
    hst: {
      cab: 6,
      shape: (L, h) => `M5.6,0 ${tail(L, h)} L0.35,${h} Q0,${h} 0.08,2.4 C0.25,2.05 0.8,1.65 1.5,1.15 C2.6,0.35 4.2,0 5.6,0 Z`,
      screen: 'M5.3,0.2 C4.3,0.24 3.3,0.48 2.5,0.95 L4.6,0.95 Z',
      front: (h) => `M0,0 L2.2,0 C1.6,0.9 1.1,1.6 1.0,${h} L0,${h} Z`,
      light: [0.5, 2.2],
    },
    // Sprinter (150, 153, 155, 156): a flat face with a gangway door.
    sprinter: {
      cab: 1.1,
      shape: (L, h) => `M0.9,0 ${tail(L, h)} L0.1,${h} L0.03,${h - 0.1} L0.05,0.45 Q0.08,0 0.9,0 Z`,
      screen: 'M0.95,0.38 L0.18,0.38 L0.16,1.3 L0.95,1.3 Z',
      front: (h) => `M0,0 L0.12,0 L0.12,1.3 L0.7,1.3 L0.7,${h} L0,${h} Z`,
      light: [0.2, 2.1],
    },
    // Express Sprinter (158, 159): the face raked back.
    express: {
      cab: 1.5,
      shape: (L, h) => `M1.4,0 ${tail(L, h)} L0.15,${h} L0.05,${h - 0.1} L0.12,1.6 L0.5,0.25 Q0.6,0 1.4,0 Z`,
      screen: 'M1.28,0.3 L0.62,0.3 L0.24,1.48 L1.28,1.48 Z',
      front: (h) => `M0,1.5 L0.9,1.5 L0.9,${h} L0,${h} Z`,
      light: [0.25, 2.1],
    },
    // Turbostar (170, 171, 172): rounded, with a bulge below the screen.
    turbostar: {
      cab: 1.7,
      shape: (L, h) => `M1.7,0 ${tail(L, h)} L0.4,${h} Q0.08,${h} 0.05,${h - 0.2} C0.02,2.1 0.15,1.9 0.25,1.5 L0.4,0.9 C0.5,0.3 0.9,0 1.7,0 Z`,
      screen: 'M1.55,0.3 C1.0,0.3 0.72,0.46 0.62,0.9 L0.46,1.45 L1.55,1.45 Z',
      front: (h) => `M0,1.45 L1.0,1.45 L1.0,${h} L0,${h} Z`,
      light: [0.25, 2.05],
    },
    // Coradia (175) and Adelante (180).
    coradia: {
      cab: 2.0,
      shape: (L, h) => `M1.9,0 ${tail(L, h)} L0.25,${h} Q0.03,${h} 0.05,${h - 0.25} L0.15,1.9 L0.45,0.9 C0.6,0.3 1.1,0 1.9,0 Z`,
      screen: 'M1.75,0.3 C1.2,0.3 0.85,0.45 0.7,0.9 L0.5,1.5 L1.75,1.5 Z',
      front: (h) => `M0,1.5 L1.1,1.5 L1.0,${h} L0,${h} Z`,
      light: [0.3, 2.1],
    },
    adelante: {
      cab: 2.6,
      shape: (L, h) => `M2.6,0 ${tail(L, h)} L0.35,${h} Q0.05,${h} 0.05,${h - 0.2} C0.05,2.2 0.2,1.7 0.45,1.2 C0.8,0.4 1.6,0 2.6,0 Z`,
      screen: 'M2.4,0.26 C1.8,0.28 1.25,0.5 0.98,0.95 L0.75,1.45 L2.3,1.45 Z',
      front: (h) => `M0,1.45 L1.5,1.45 L1.3,${h} L0,${h} Z`,
      light: [0.35, 2.05],
    },
    // Civity (195, 196, 197, 331, 397).
    civity: {
      cab: 2.0,
      shape: (L, h) => `M2.0,0 ${tail(L, h)} L0.35,${h} Q0.06,${h} 0.05,${h - 0.15} C0.05,2.3 0.15,2.0 0.25,1.7 L0.6,0.7 C0.75,0.25 1.2,0 2.0,0 Z`,
      screen: 'M1.85,0.28 C1.3,0.3 0.95,0.42 0.8,0.75 L0.45,1.6 L1.8,1.6 Z',
      front: (h) => `M0,1.6 L1.2,1.6 L1.1,${h} L0,${h} Z`,
      light: [0.3, 2.15],
      mask: '#1a1f24',
    },
    // FLIRT (231, 745, 755, 756): a bubble nose over a jutting lower front.
    flirt: {
      cab: 3.2,
      shape: (L, h) => `M3.2,0 ${tail(L, h)} L0.45,${h} Q0.05,${h} 0.02,${h - 0.3} C0,1.95 0.25,1.7 0.55,1.45 L1.25,0.6 C1.6,0.18 2.2,0 3.2,0 Z`,
      screen: 'M3.0,0.22 C2.3,0.24 1.75,0.42 1.45,0.75 L0.85,1.42 L2.6,1.42 Z',
      front: (h) => `M0,1.5 L1.6,1.5 L1.5,${h} L0,${h} Z`,
      light: [0.3, 2.1],
      mask: '#1a1f24',
    },
    // Juniper (458).
    juniper: {
      cab: 1.4,
      shape: (L, h) => `M1.3,0 ${tail(L, h)} L0.3,${h} Q0,${h} 0.02,${h - 0.3} L0.15,1.5 L0.28,0.4 Q0.35,0 1.3,0 Z`,
      screen: 'M1.2,0.3 L0.48,0.3 Q0.38,0.33 0.36,0.45 L0.24,1.4 L1.2,1.4 Z',
      front: (h) => `M0,1.4 L0.9,1.4 L0.9,${h} L0,${h} Z`,
      light: [0.2, 2.1],
    },
    // CAF 333: a raked, rounded nose, dark round the windscreen, the warning colour wrapping round below.
    caf333: {
      cab: 2.2,
      shape: (L, h) => `M2.3,0 ${tail(L, h)} L0.3,${h} Q0.04,${h} 0.04,${h - 0.3} L0.1,1.55 C0.3,0.95 0.95,0.2 2.3,0 Z`,
      screen: 'M2.1,0.3 C1.5,0.33 1.05,0.6 0.75,0.95 L0.42,1.5 L2.1,1.5 Z',
      front: (h) => `M0,1.5 L1.35,1.5 L1.25,${h} L0,${h} Z`,
      light: [0.25, 2.0],
      mask: '#1a1f24',
    },
    // PEP-derived and other older units (313, 319, 455, 456, 507, 508): a flat face.
    flat: {
      cab: 1.0,
      shape: (L, h) => `M0.8,0 ${tail(L, h)} L0.08,${h} L0.04,${h - 0.1} L0.06,0.3 Q0.1,0 0.8,0 Z`,
      screen: 'M0.9,0.4 L0.14,0.4 L0.13,1.32 L0.9,1.32 Z',
      front: (h) => `M0,0 L0.1,0 L0.1,1.32 L0.7,1.32 L0.7,${h} L0,${h} Z`,
      light: [0.18, 2.1],
    },
    // Mark 3-based units (317-323) and the 769: a flat face with a gangway, slightly raked.
    mk3emu: {
      cab: 1.2,
      shape: (L, h) => `M1.0,0 ${tail(L, h)} L0.1,${h} L0.04,${h - 0.1} L0.08,1.0 L0.25,0.25 Q0.32,0 1.0,0 Z`,
      screen: 'M1.0,0.32 L0.38,0.32 L0.2,1.0 L0.17,1.35 L1.0,1.35 Z',
      front: (h) => `M0,1.35 L0.75,1.35 L0.75,${h} L0,${h} Z`,
      light: [0.2, 2.1],
    },
    // Merseyrail 777.
    stadler777: {
      cab: 2.0,
      shape: (L, h) => `M2.0,0 ${tail(L, h)} L0.35,${h} Q0.05,${h} 0.03,${h - 0.2} L0.15,1.8 L0.55,0.6 C0.7,0.2 1.1,0 2.0,0 Z`,
      screen: 'M1.85,0.28 C1.3,0.3 0.95,0.42 0.8,0.75 L0.45,1.6 L1.8,1.6 Z',
      front: (h) => `M0,1.6 L1.2,1.6 L1.1,${h} L0,${h} Z`,
      light: [0.3, 2.0],
      mask: '#1a1f24',
    },
    // Driving van trailers (Mark 3 and Mark 4) and Mark 5a driving trailers.
    dvt: {
      cab: 2.2,
      shape: (L, h) => `M2.2,0 ${tail(L, h)} L0.2,${h} L0.05,${h - 0.1} L0.1,2.0 L0.6,0.7 C0.9,0.2 1.4,0 2.2,0 Z`,
      screen: 'M2.0,0.28 C1.5,0.3 1.15,0.45 0.95,0.85 L0.72,1.3 L1.95,1.3 Z',
      front: (h) => `M0,1.3 L1.3,1.3 L1.1,${h} L0,${h} Z`,
      light: [0.25, 2.1],
    },
    // Locomotives.
    loco66: { // 59, 66, 70-ish: an upright cab with a raked screen.
      cab: 1.6,
      shape: (L, h) => `M1.3,0 ${tail(L, h, 0.1)} L0.1,${h} L0.05,${h - 0.1} L0.08,1.3 L0.35,0.3 Q0.42,0 1.3,0 Z`,
      screen: 'M1.25,0.3 L0.5,0.3 L0.25,1.2 L1.25,1.2 Z',
      front: (h) => `M0,1.2 L0.9,1.2 L0.9,${h} L0,${h} Z`,
      light: [0.2, 2.1],
    },
    loco68: { // 68, 88, 99: a tall raked face.
      cab: 1.8,
      shape: (L, h) => `M1.7,0 ${tail(L, h, 0.1)} L0.12,${h} L0.05,${h - 0.1} L0.12,1.6 L0.55,0.2 Q0.6,0 1.7,0 Z`,
      screen: 'M1.55,0.25 L0.68,0.25 L0.3,1.45 L1.55,1.45 Z',
      front: (h) => `M0,1.45 L1.0,1.45 L1.0,${h} L0,${h} Z`,
      light: [0.25, 2.15],
    },
    loco90: { // 86, 87, 90, 92: a flat electric's face.
      cab: 1.4,
      shape: (L, h) => `M1.2,0 ${tail(L, h, 0.1)} L0.08,${h} L0.04,${h - 0.1} L0.06,1.3 L0.22,0.3 Q0.28,0 1.2,0 Z`,
      screen: 'M1.15,0.32 L0.38,0.32 L0.2,1.25 L1.15,1.25 Z',
      front: (h) => `M0,1.25 L0.85,1.25 L0.85,${h} L0,${h} Z`,
      light: [0.2, 2.1],
    },
    loco67: { // 67: rounded and raked.
      cab: 1.9,
      shape: (L, h) => `M1.8,0 ${tail(L, h, 0.1)} L0.2,${h} Q0.03,${h} 0.05,${h - 0.2} L0.18,1.5 L0.5,0.45 C0.65,0.1 1.0,0 1.8,0 Z`,
      screen: 'M1.65,0.28 C1.2,0.28 0.88,0.38 0.72,0.65 L0.4,1.35 L1.65,1.35 Z',
      front: (h) => `M0,1.35 L1.1,1.35 L1.0,${h} L0,${h} Z`,
      light: [0.25, 2.1],
    },
    loco91: { // 91 No. 1 end: a wedge.
      cab: 4.2,
      shape: (L, h) => `M4.2,0 ${tail(L, h, 0.1)} L0.3,${h} Q0,${h} 0.06,2.35 C0.4,1.8 1.4,1.0 2.4,0.45 C3.0,0.12 3.5,0 4.2,0 Z`,
      screen: 'M3.95,0.22 C3.2,0.26 2.6,0.5 2.15,0.85 L3.6,0.85 Z',
      front: (h) => `M0,0 L2.0,0 C1.5,0.9 1.0,1.6 0.9,${h} L0,${h} Z`,
      light: [0.4, 2.2],
    },
    // London Underground.
    tube: { // 1992, 1995, 1996, 2009: rounded.
      cab: 1.1,
      shape: (L, h) => `M0.75,0 L${L - 0.4},0 Q${L},0 ${L},0.5 L${L},${h} L0.2,${h} Q0,${h} 0,${h - 0.2} L0.04,0.6 Q0.08,0 0.75,0 Z`,
      screen: 'M0.95,0.42 L0.3,0.42 Q0.17,0.45 0.15,0.62 L0.12,1.4 L0.95,1.4 Z',
      front: (h) => `M0,0 L1.05,0 L1.05,${h} L0,${h} Z`,
      light: [0.2, 1.85],
    },
    tube72: { // 1972 and 1973: a flat face.
      cab: 1.0,
      shape: (L, h) => `M0.5,0 L${L - 0.4},0 Q${L},0 ${L},0.5 L${L},${h} L0.05,${h} L0.03,0.4 Q0.05,0 0.5,0 Z`,
      screen: 'M0.9,0.45 L0.12,0.45 L0.1,1.3 L0.9,1.3 Z',
      front: (h) => `M0,0 L0.95,0 L0.95,${h} L0,${h} Z`,
      light: [0.15, 1.8],
    },
    // D78 Stock rebuilt as a D-Train (484): flat like 1972 Stock, the warning colour low on the face only.
    d78: {
      cab: 1.0,
      shape: (L, h) => `M0.5,0 L${L - 0.4},0 Q${L},0 ${L},0.5 L${L},${h} L0.05,${h} L0.03,0.4 Q0.05,0 0.5,0 Z`,
      screen: 'M0.9,0.45 L0.12,0.45 L0.1,1.3 L0.9,1.3 Z',
      front: (h) => `M0,1.35 L0.12,1.35 L0.12,${h} L0,${h} Z`,
      light: [0.15, 1.8],
    },
    tube24: { // 2024 Stock: smooth and sloping.
      cab: 1.6,
      shape: (L, h) => `M1.4,0 L${L - 0.4},0 Q${L},0 ${L},0.5 L${L},${h} L0.3,${h} Q0.02,${h} 0.02,${h - 0.25} L0.1,1.2 C0.2,0.4 0.6,0 1.4,0 Z`,
      screen: 'M1.3,0.35 C0.8,0.36 0.5,0.5 0.4,0.85 L0.25,1.4 L1.3,1.4 Z',
      front: (h) => `M0,0 L1.5,0 L1.5,${h} L0,${h} Z`,
      light: [0.2, 1.85],
      mask: '#1a1f24',
    },
    sstock: { // S7 and S8: a big flat screen.
      cab: 1.2,
      shape: (L, h) => `M1.0,0 ${tail(L, h, 0.3)} L0.2,${h} Q0.02,${h} 0.03,${h - 0.2} L0.12,0.7 Q0.2,0 1.0,0 Z`,
      screen: 'M1.1,0.35 L0.3,0.35 Q0.2,0.38 0.18,0.5 L0.12,1.5 L1.1,1.5 Z',
      front: (h) => `M0,0 L1.15,0 L1.15,${h} L0,${h} Z`,
      light: [0.18, 2.0],
      mask: '#1a1f24',
    },
    dlr: { // DLR: no driver's cab, a big end window.
      cab: 0.9,
      shape: (L, h) => `M0.6,0 ${tail(L, h, 0.25)} L0.2,${h} Q0.02,${h} 0.03,${h - 0.2} L0.06,0.4 Q0.1,0 0.6,0 Z`,
      screen: 'M0.85,0.35 L0.22,0.35 Q0.14,0.38 0.13,0.5 L0.1,1.55 L0.85,1.55 Z',
      front: null,
      light: [0.18, 2.0],
    },
  };

  // ---- Classes ----
  // len: car length (m); h: visible body height; doors: centres as fractions of
  // the car, with width (m) and leaves; win: windows ('band' sits in a dark
  // band, 'sep' are separate, 'tube' tall and rounded); cars: a usual length;
  // power: 'ac' (pantograph), 'dc' (third rail), 'dual', 'diesel'; op: the
  // operator whose colours it is shown in.
  const U = (o) => ({ len: 20, h: 2.75, doorW: 1.5, leaves: 2, win: { style: 'band', w: 1.5, gap: 0.35 }, cars: 4, ...o });
  const CLASSES = {
    // Electric units
    '313': U({ nose: 'flat', doors: [0.25, 0.75], win: { style: 'sep', w: 1.5, gap: 0.45 }, cars: 3, power: 'dual', op: 'Great Northern', label: 'Class 313' }),
    '319': U({ nose: 'flat', doors: [0.25, 0.75], doorW: 1.5, win: { style: 'sep', w: 1.4, gap: 0.4 }, power: 'dual', op: 'Northern', label: 'Class 319' }),
    '333': U({ nose: 'caf333', doors: [0.3, 0.7], doorW: 1.3, len: 23.4, win: { style: 'band', w: 1.4, gap: 0.4 }, power: 'ac', op: 'Northern', label: 'Class 333' }),
    '317': U({ nose: 'mk3emu', doors: [0.3, 0.7], doorW: 1.2, win: { style: 'sep', w: 1.5, gap: 0.4 }, len: 20, power: 'ac', op: 'Greater Anglia', label: 'Class 317' }),
    '318': U({ nose: 'mk3emu', doors: [0.08, 0.92], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.6, gap: 0.45 }, cars: 3, power: 'ac', op: 'ScotRail', label: 'Class 318' }),
    '320': U({ nose: 'mk3emu', doors: [0.3, 0.7], doorW: 1.2, win: { style: 'sep', w: 1.6, gap: 0.45 }, cars: 3, power: 'ac', op: 'ScotRail', label: 'Class 320' }),
    '321': U({ nose: 'mk3emu', doors: [0.3, 0.7], doorW: 1.2, win: { style: 'sep', w: 1.6, gap: 0.4 }, power: 'ac', op: 'Northern', label: 'Class 321' }),
    '323': U({ nose: 'juniper', doors: [0.3, 0.7], doorW: 1.3, win: { style: 'sep', w: 1.4, gap: 0.4 }, len: 23.4, cars: 3, power: 'ac', op: 'West Midlands Trains', label: 'Class 323' }),
    '331': U({ nose: 'civity', doors: [0.3, 0.7], doorW: 1.3, len: 23.6, cars: 3, power: 'ac', op: 'Northern', label: 'Class 331 Civity' }),
    '345': U({ nose: 'aventra', doors: [0.2, 0.5, 0.8], doorW: 1.6, len: 22.5, cars: 9, power: 'ac', op: 'Elizabeth line', label: 'Class 345 Aventra' }),
    '350': U({ nose: 'desiro', doors: [0.27, 0.73], doorW: 1.3, cars: 4, power: 'dual', op: 'West Midlands Trains', label: 'Class 350 Desiro' }),
    '357': U({ nose: 'electrostar', doors: [0.3, 0.7], power: 'ac', op: 'c2c', label: 'Class 357 Electrostar' }),
    '360': U({ nose: 'desiro', doors: [0.27, 0.73], doorW: 1.3, power: 'ac', op: 'East Midlands Railway', label: 'Class 360 Desiro' }),
    '375': U({ nose: 'electrostar', doors: [0.3, 0.7], power: 'dc', op: 'Southeastern', label: 'Class 375 Electrostar' }),
    '376': U({ nose: 'electrostar', doors: [0.3, 0.7], doorW: 1.8, win: { style: 'band', w: 1.3, gap: 0.35 }, cars: 5, power: 'dc', op: 'Southeastern', label: 'Class 376 Electrostar' }),
    '377': U({ nose: 'electrostar', doors: [0.3, 0.7], power: 'dc', op: 'Southern', label: 'Class 377 Electrostar' }),
    '378': U({ nose: 'electrostar', doors: [0.2, 0.5, 0.8], doorW: 1.6, win: { style: 'band', w: 1.1, gap: 0.3 }, cars: 5, power: 'dual', op: 'London Overground', label: 'Class 378 Capitalstar' }),
    '379': U({ nose: 'electrostar', doors: [0.3, 0.7], power: 'ac', op: 'Greater Anglia', label: 'Class 379 Electrostar' }),
    '380': U({ nose: 'desiro', doors: [0.27, 0.73], doorW: 1.3, cars: 4, power: 'ac', op: 'ScotRail', label: 'Class 380 Desiro' }),
    '385': U({ nose: 'at200', doors: [0.3, 0.7], doorW: 1.3, len: 23, cars: 4, power: 'ac', op: 'ScotRail', label: 'Class 385 AT200' }),
    '387': U({ nose: 'electrostar', doors: [0.3, 0.7], power: 'dual', op: 'Great Northern', label: 'Class 387 Electrostar' }),
    '390': U({ nose: 'pendolino', doors: [0.05, 0.95], doorW: 0.85, leaves: 1, len: 23.9, h: 2.7, win: { style: 'sep', w: 1.0, gap: 0.85, h: 0.78 }, cars: 9, power: 'ac', op: 'Avanti West Coast', label: 'Class 390 Pendolino' }),
    '395': U({ nose: 'javelin', doors: [0.1, 0.9], doorW: 1.0, leaves: 1, win: { style: 'band', w: 1.3, gap: 0.4 }, cars: 6, power: 'dual', op: 'Southeastern', label: 'Class 395 Javelin' }),
    '374': U({ nose: 'javelin', doors: [0.08, 0.92], doorW: 0.9, leaves: 1, len: 24.2, win: { style: 'band', w: 1.4, gap: 0.5 }, cars: 8, power: 'ac', op: 'Eurostar', label: 'Class 374 e320' }),
    '397': U({ nose: 'civity', doors: [0.3, 0.7], doorW: 1.2, leaves: 2, len: 23.6, cars: 5, power: 'ac', op: 'TransPennine Express', label: 'Class 397 Civity' }),
    '398': U({ nose: 'stadler777', doors: [0.3, 0.7], doorW: 1.3, len: 12.5, h: 2.6, cars: 3, power: 'ac', op: 'Transport for Wales', label: 'Class 398 Citylink', jacobs: true }),
    '444': U({ nose: 'desiro444', doors: [0.07, 0.93], doorW: 0.9, leaves: 1, len: 23.6, win: { style: 'band', w: 1.4, gap: 0.45 }, cars: 5, power: 'dc', op: 'South Western Railway', label: 'Class 444 Desiro' }),
    '450': U({ nose: 'desiro', doors: [0.27, 0.73], doorW: 1.3, power: 'dc', op: 'South Western Railway', label: 'Class 450 Desiro' }),
    '455': U({ nose: 'flat', doors: [0.25, 0.75], doorW: 1.5, win: { style: 'sep', w: 1.4, gap: 0.4 }, power: 'dc', op: 'South Western Railway', label: 'Class 455' }),
    '456': U({ nose: 'flat', doors: [0.25, 0.75], doorW: 1.5, win: { style: 'sep', w: 1.4, gap: 0.4 }, cars: 2, power: 'dc', op: 'South Western Railway', label: 'Class 456' }),
    '458': U({ nose: 'juniper', doors: [0.3, 0.7], doorW: 1.3, cars: 5, power: 'dc', op: 'South Western Railway', label: 'Class 458 Juniper' }),
    '465': U({ nose: 'networker', doors: [0.25, 0.75], doorW: 1.4, win: { style: 'band', w: 1.4, gap: 0.4 }, power: 'dc', op: 'Southeastern', label: 'Class 465 Networker' }),
    '466': U({ nose: 'networker', doors: [0.25, 0.75], doorW: 1.4, win: { style: 'band', w: 1.4, gap: 0.4 }, cars: 2, power: 'dc', op: 'Southeastern', label: 'Class 466 Networker' }),
    '484': U({ nose: 'd78', doors: [0.16, 0.39, 0.61, 0.84], doorW: 1.1, leaves: 1, win: { style: 'sep', w: 1.6, gap: 0.4 }, len: 18.4, h: 2.4, cars: 2, power: 'dc', op: 'Island Line', label: 'Class 484 D-Train' }),
    '507': U({ nose: 'flat', doors: [0.25, 0.75], win: { style: 'sep', w: 1.4, gap: 0.4 }, cars: 3, power: 'dc', op: 'Merseyrail', label: 'Class 507' }),
    '508': U({ nose: 'flat', doors: [0.25, 0.75], win: { style: 'sep', w: 1.4, gap: 0.4 }, cars: 3, power: 'dc', op: 'Merseyrail', label: 'Class 508' }),
    '700': U({ nose: 'desiroCity', doors: [0.28, 0.72], doorW: 1.6, cars: 12, power: 'dual', op: 'Thameslink', label: 'Class 700 Desiro City' }),
    '701': U({ nose: 'aventra', doors: [0.28, 0.72], doorW: 1.6, cars: 10, power: 'dc', op: 'South Western Railway', label: 'Class 701 Arterio' }),
    '707': U({ nose: 'desiroCity', doors: [0.28, 0.72], doorW: 1.6, cars: 5, power: 'dc', op: 'Southeastern', label: 'Class 707 Desiro City' }),
    '710': U({ nose: 'aventra', doors: [0.2, 0.5, 0.8], doorW: 1.6, cars: 4, power: 'dual', op: 'London Overground', label: 'Class 710 Aventra' }),
    '717': U({ nose: 'desiroCity', doors: [0.28, 0.72], doorW: 1.6, cars: 6, power: 'dual', op: 'Great Northern', label: 'Class 717 Desiro City' }),
    '720': U({ nose: 'aventra', doors: [0.28, 0.72], doorW: 1.6, len: 24.5, cars: 5, power: 'ac', op: 'Greater Anglia', label: 'Class 720 Aventra' }),
    '730': U({ nose: 'aventra', doors: [0.28, 0.72], doorW: 1.4, len: 24.5, cars: 5, power: 'ac', op: 'West Midlands Trains', label: 'Class 730 Aventra' }),
    '745': U({ nose: 'flirt', doors: [0.5], doorW: 1.3, len: 17, cars: 12, power: 'ac', op: 'Greater Anglia', label: 'Class 745 FLIRT', jacobs: true }),
    '755': U({ nose: 'flirt', doors: [0.5], doorW: 1.3, len: 15, cars: 4, power: 'bimode', op: 'Greater Anglia', label: 'Class 755 FLIRT', jacobs: true }),
    '756': U({ nose: 'flirt', doors: [0.5], doorW: 1.3, len: 15, cars: 4, power: 'bimode', op: 'Transport for Wales', label: 'Class 756 FLIRT', jacobs: true }),
    '769': U({ nose: 'mk3emu', doors: [0.3, 0.7], doorW: 1.2, win: { style: 'sep', w: 1.6, gap: 0.4 }, power: 'bimode', op: 'Transport for Wales', label: 'Class 769 Flex' }),
    '777': U({ nose: 'stadler777', doors: [0.3, 0.7], doorW: 1.3, len: 16, h: 2.6, cars: 4, power: 'dc', op: 'Merseyrail', label: 'Class 777', jacobs: true }),
    '800': U({ nose: 'at300', doors: [0.06, 0.94], doorW: 0.85, leaves: 1, len: 26, win: { style: 'band', w: 1.45, gap: 0.45 }, cars: 9, power: 'bimode', op: 'LNER', label: 'Class 800 Azuma' }),
    '801': U({ nose: 'at300', doors: [0.06, 0.94], doorW: 0.85, leaves: 1, len: 26, win: { style: 'band', w: 1.45, gap: 0.45 }, cars: 9, power: 'ac', op: 'LNER', label: 'Class 801 Azuma' }),
    '802': U({ nose: 'at300', doors: [0.06, 0.94], doorW: 0.85, leaves: 1, len: 26, win: { style: 'band', w: 1.45, gap: 0.45 }, cars: 5, power: 'bimode', op: 'TransPennine Express', label: 'Class 802 Nova 1' }),
    '805': U({ nose: 'at300', doors: [0.06, 0.94], doorW: 0.85, leaves: 1, len: 26, win: { style: 'band', w: 1.45, gap: 0.45 }, cars: 5, power: 'bimode', op: 'Avanti West Coast', label: 'Class 805 Evero' }),
    '807': U({ nose: 'at300', doors: [0.06, 0.94], doorW: 0.85, leaves: 1, len: 26, win: { style: 'band', w: 1.45, gap: 0.45 }, cars: 7, power: 'ac', op: 'Avanti West Coast', label: 'Class 807 Evero' }),
    '810': U({ nose: 'at300', doors: [0.06, 0.94], doorW: 0.85, leaves: 1, len: 24, win: { style: 'band', w: 1.45, gap: 0.45 }, cars: 5, power: 'bimode', op: 'East Midlands Railway', label: 'Class 810 Aurora' }),
    // Diesel units
    '150': U({ nose: 'sprinter', doors: [0.33, 0.7], doorW: 1.2, win: { style: 'sep', w: 1.5, gap: 0.4 }, cars: 2, power: 'diesel', op: 'Northern', label: 'Class 150 Sprinter' }),
    '153': U({ nose: 'sprinter', doors: [0.12, 0.88], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.5, gap: 0.45 }, len: 23, cars: 1, power: 'diesel', op: 'Transport for Wales', label: 'Class 153 Super Sprinter' }),
    '155': U({ nose: 'sprinter', doors: [0.12, 0.88], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.5, gap: 0.45 }, len: 23, cars: 2, power: 'diesel', op: 'Northern', label: 'Class 155 Super Sprinter' }),
    '156': U({ nose: 'sprinter', doors: [0.12, 0.88], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.5, gap: 0.45 }, len: 23, cars: 2, power: 'diesel', op: 'ScotRail', label: 'Class 156 Super Sprinter' }),
    '158': U({ nose: 'express', doors: [0.12, 0.88], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.5, gap: 0.4 }, len: 22.6, cars: 2, power: 'diesel', op: 'Northern', label: 'Class 158 Express Sprinter' }),
    '159': U({ nose: 'express', doors: [0.12, 0.88], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.5, gap: 0.4 }, len: 22.6, cars: 3, power: 'diesel', op: 'South Western Railway', label: 'Class 159 Express Sprinter' }),
    '165': U({ nose: 'networker', doors: [0.25, 0.75], doorW: 1.3, win: { style: 'band', w: 1.4, gap: 0.4 }, len: 23, cars: 2, power: 'diesel', op: 'GWR', label: 'Class 165 Networker Turbo' }),
    '166': U({ nose: 'networker', doors: [0.25, 0.75], doorW: 1.3, win: { style: 'band', w: 1.4, gap: 0.4 }, len: 23, cars: 3, power: 'diesel', op: 'GWR', label: 'Class 166 Networker Turbo' }),
    '168': U({ nose: 'turbostar', doors: [0.25, 0.75], doorW: 1.2, len: 23.6, cars: 3, power: 'diesel', op: 'Chiltern Railways', label: 'Class 168 Clubman' }),
    '170': U({ nose: 'turbostar', doors: [0.28, 0.72], doorW: 1.2, len: 23.6, cars: 3, power: 'diesel', op: 'ScotRail', label: 'Class 170 Turbostar' }),
    '171': U({ nose: 'turbostar', doors: [0.28, 0.72], doorW: 1.2, len: 23.6, cars: 2, power: 'diesel', op: 'Southern', label: 'Class 171 Turbostar' }),
    '172': U({ nose: 'turbostar', doors: [0.28, 0.72], doorW: 1.2, len: 23.6, cars: 2, power: 'diesel', op: 'West Midlands Trains', label: 'Class 172 Turbostar' }),
    '175': U({ nose: 'coradia', doors: [0.1, 0.9], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.3, gap: 0.4 }, len: 23.7, cars: 3, power: 'diesel', op: 'Transport for Wales', label: 'Class 175 Coradia' }),
    '180': U({ nose: 'adelante', doors: [0.1, 0.9], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.3, gap: 0.4 }, len: 23.7, cars: 5, power: 'diesel', op: 'Grand Central', label: 'Class 180 Adelante' }),
    '185': U({ nose: 'desiro', doors: [0.27, 0.73], doorW: 1.3, len: 23.8, cars: 3, power: 'diesel', op: 'TransPennine Express', label: 'Class 185 Desiro' }),
    '195': U({ nose: 'civity', doors: [0.3, 0.7], doorW: 1.3, len: 24, cars: 2, power: 'diesel', op: 'Northern', label: 'Class 195 Civity' }),
    '196': U({ nose: 'civity', doors: [0.3, 0.7], doorW: 1.3, len: 24, cars: 4, power: 'diesel', op: 'West Midlands Trains', label: 'Class 196 Civity' }),
    '197': U({ nose: 'civity', doors: [0.3, 0.7], doorW: 1.3, len: 24, cars: 2, power: 'diesel', op: 'Transport for Wales', label: 'Class 197 Civity' }),
    '220': U({ nose: 'voyager', doors: [0.07, 0.93], doorW: 0.85, leaves: 1, len: 23.7, win: { style: 'sep', w: 1.1, gap: 0.55 }, cars: 4, power: 'diesel', op: 'CrossCountry', label: 'Class 220 Voyager' }),
    '221': U({ nose: 'voyager', doors: [0.07, 0.93], doorW: 0.85, leaves: 1, len: 23.7, win: { style: 'sep', w: 1.1, gap: 0.55 }, cars: 5, power: 'diesel', op: 'CrossCountry', label: 'Class 221 Super Voyager' }),
    '222': U({ nose: 'voyager', doors: [0.07, 0.93], doorW: 0.85, leaves: 1, len: 23.7, win: { style: 'sep', w: 1.1, gap: 0.55 }, cars: 5, power: 'diesel', op: 'East Midlands Railway', label: 'Class 222 Meridian' }),
    '230': U({ nose: 'tube72', doors: [0.25, 0.75], doorW: 1.4, win: { style: 'sep', w: 1.1, gap: 0.35 }, len: 18.4, h: 2.4, cars: 3, power: 'bimode', op: 'Transport for Wales', label: 'Class 230 D-Train' }),
    '231': U({ nose: 'flirt', doors: [0.5], doorW: 1.3, len: 15, cars: 4, power: 'diesel', op: 'Transport for Wales', label: 'Class 231 FLIRT', jacobs: true }),
    // Locomotive-hauled: draw with loco + vehicles.
    '43': { kind: 'loco', nose: 'hst', len: 17.8, h: 2.75, power: 'diesel', op: 'GWR', label: 'Class 43 HST power car', hst: true },
    '66': { kind: 'loco', nose: 'loco66', len: 21.4, h: 2.75, power: 'diesel', op: 'DB Cargo', label: 'Class 66', bothCabs: true },
    '70': { kind: 'loco', nose: 'loco66', len: 21.7, h: 2.8, power: 'diesel', op: 'Freightliner', label: 'Class 70', bothCabs: true },
    '59': { kind: 'loco', nose: 'loco66', len: 21.4, h: 2.75, power: 'diesel', op: 'GB Railfreight', label: 'Class 59', bothCabs: true },
    '60': { kind: 'loco', nose: 'loco90', len: 21.3, h: 2.75, power: 'diesel', op: 'Colas Rail', label: 'Class 60', bothCabs: true },
    '67': { kind: 'loco', nose: 'loco67', len: 19.7, h: 2.75, power: 'diesel', op: 'DB Cargo', label: 'Class 67', bothCabs: true },
    '68': { kind: 'loco', nose: 'loco68', len: 20.5, h: 2.75, power: 'diesel', op: 'Direct Rail Services', label: 'Class 68', bothCabs: true },
    '88': { kind: 'loco', nose: 'loco68', len: 20.5, h: 2.75, power: 'ac', op: 'Direct Rail Services', label: 'Class 88', bothCabs: true },
    '90': { kind: 'loco', nose: 'loco90', len: 18.8, h: 2.75, power: 'ac', op: 'Freightliner', label: 'Class 90', bothCabs: true },
    '91': { kind: 'loco', nose: 'loco91', len: 19.4, h: 2.75, power: 'ac', op: 'LNER', label: 'Class 91', backNose: 'loco90' },
    '92': { kind: 'loco', nose: 'loco90', len: 21.3, h: 2.75, power: 'ac', op: 'Caledonian Sleeper', label: 'Class 92', bothCabs: true },
    '73': { kind: 'loco', nose: 'loco90', len: 16.4, h: 2.65, power: 'dc', op: 'Caledonian Sleeper', label: 'Class 73/9', bothCabs: true },
    '57': { kind: 'loco', nose: 'loco90', len: 19.4, h: 2.75, power: 'diesel', op: 'Direct Rail Services', label: 'Class 57', bothCabs: true },
    '93': { kind: 'loco', nose: 'loco68', len: 20.5, h: 2.75, power: 'ac', op: 'Rail Operations Group', label: 'Class 93', bothCabs: true },
    // Coaches and wagons
    mk3: { kind: 'coach', len: 23, h: 2.75, doors: [0.035, 0.965], doorW: 0.8, leaves: 1, win: { style: 'sep', w: 1.65, gap: 0.5 }, label: 'Mark 3 coach' },
    mk3dvt: { kind: 'coach', nose: 'dvt', len: 18.8, h: 2.75, doors: [0.95], doorW: 1.2, leaves: 1, win: { style: 'none' }, label: 'Mark 3 DVT', cab: true },
    mk4: { kind: 'coach', len: 23, h: 2.75, doors: [0.04, 0.96], doorW: 0.85, leaves: 1, win: { style: 'sep', w: 1.3, gap: 0.6 }, label: 'Mark 4 coach' },
    mk5: { kind: 'coach', len: 22.2, h: 2.75, doors: [0.06, 0.94], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 1.2, gap: 0.5 }, label: 'Mark 5 coach' },
    mk5sleeper: { kind: 'coach', len: 22.2, h: 2.75, doors: [0.06], doorW: 0.9, leaves: 1, win: { style: 'sep', w: 0.9, gap: 1.0 }, label: 'Mark 5 sleeper' },
    intermodal: { kind: 'wagon', len: 20, load: 'containers', label: 'Container flat' },
    hopper: { kind: 'wagon', len: 16, load: 'hopper', label: 'Hopper' },
    tank: { kind: 'wagon', len: 18, load: 'tank', label: 'Tank wagon' },
    box: { kind: 'wagon', len: 15, load: 'box', label: 'Box wagon' },
    // London Underground, DLR
    'lu1972': U({ nose: 'tube72', doors: [0.2, 0.5, 0.8], doorW: 1.4, len: 16, h: 2.25, win: { style: 'tube', w: 0.9, gap: 0.3 }, cars: 7, power: 'dc', op: 'Bakerloo line', label: '1972 Stock', tube: true }),
    'lu1973': U({ nose: 'tube72', doors: [0.2, 0.5, 0.8], doorW: 1.4, len: 17.5, h: 2.25, win: { style: 'tube', w: 0.9, gap: 0.3 }, cars: 6, power: 'dc', op: 'Piccadilly line', label: '1973 Stock', tube: true }),
    'lu1992': U({ nose: 'tube', doors: [0.2, 0.5, 0.8], doorW: 1.5, len: 16.2, h: 2.25, win: { style: 'tube', w: 0.95, gap: 0.3 }, cars: 8, power: 'dc', op: 'Central line', label: '1992 Stock', tube: true }),
    'lu1995': U({ nose: 'tube', doors: [0.2, 0.5, 0.8], doorW: 1.5, len: 17.8, h: 2.25, win: { style: 'tube', w: 0.95, gap: 0.3 }, cars: 6, power: 'dc', op: 'Northern line', label: '1995 Stock', tube: true }),
    'lu1996': U({ nose: 'tube', doors: [0.2, 0.5, 0.8], doorW: 1.5, len: 17.8, h: 2.25, win: { style: 'tube', w: 0.95, gap: 0.3 }, cars: 7, power: 'dc', op: 'Jubilee line', label: '1996 Stock', tube: true }),
    'lu2009': U({ nose: 'tube', doors: [0.2, 0.5, 0.8], doorW: 1.5, len: 16.6, h: 2.3, win: { style: 'tube', w: 0.95, gap: 0.3 }, cars: 8, power: 'dc', op: 'Victoria line', label: '2009 Stock', tube: true }),
    'lu2024': U({ nose: 'tube24', doors: [0.25, 0.5, 0.75], doorW: 1.6, len: 12.9, h: 2.3, win: { style: 'tube', w: 1.0, gap: 0.3 }, cars: 9, power: 'dc', op: 'Piccadilly line', label: '2024 Stock', tube: true, open: true }),
    'luS7': U({ nose: 'sstock', doors: [0.18, 0.5, 0.82], doorW: 1.6, len: 15.6, h: 2.65, win: { style: 'band', w: 1.0, gap: 0.3 }, cars: 7, power: 'dc', op: 'District line', label: 'S7 Stock', open: true }),
    'luS8': U({ nose: 'sstock', doors: [0.18, 0.5, 0.82], doorW: 1.6, len: 15.6, h: 2.65, win: { style: 'band', w: 1.0, gap: 0.3 }, cars: 8, power: 'dc', op: 'Metropolitan line', label: 'S8 Stock', open: true }),
    'dlrB07': U({ nose: 'dlr', doors: [0.25, 0.75], doorW: 1.5, len: 14, h: 2.5, win: { style: 'band', w: 1.2, gap: 0.3 }, cars: 6, power: 'dc', op: 'DLR', label: 'DLR B07', jacobs: true, driverless: true }),
    'dlrB23': U({ nose: 'dlr', doors: [0.2, 0.5, 0.8], doorW: 1.5, len: 17, h: 2.5, win: { style: 'band', w: 1.2, gap: 0.3 }, cars: 5, power: 'dc', op: 'DLR', label: 'DLR B23', open: true, driverless: true }),
    // Class not known: a plain train of its kind, shown in its operator's colours.
    plainEmu: U({ nose: 'plain', doors: [0.3, 0.7], power: 'ac', label: 'Electric unit, class not known' }),
    plainEmuDc: U({ nose: 'plain', doors: [0.3, 0.7], power: 'dc', label: 'Third-rail electric unit, class not known' }),
    plainDmu: U({ nose: 'plain', doors: [0.25, 0.75], doorW: 1.3, len: 23, cars: 2, power: 'diesel', label: 'Diesel unit, class not known' }),
    plainFast: U({ nose: 'plainFast', doors: [0.07, 0.93], doorW: 0.85, leaves: 1, len: 24, win: { style: 'band', w: 1.4, gap: 0.45 }, cars: 5, power: 'ac', label: 'High-speed electric train, class not known' }),
    plainFastDiesel: U({ nose: 'plainFast', doors: [0.07, 0.93], doorW: 0.85, leaves: 1, len: 24, win: { style: 'band', w: 1.4, gap: 0.45 }, cars: 5, power: 'diesel', label: 'High-speed diesel train, class not known' }),
  };

  // ---- Liveries, by operator ----
  // body, roof, band (window band), door, skirt, front (warning panel),
  // stripes: [top, height, colour] in metres from the roof.
  const YELLOW = '#f4c400';
  const L0 = { roof: '#8f979f', band: '#0d1115', skirt: '#2c3137', front: YELLOW, stripes: [] };
  const LIVERIES = {
    Southern: { ...L0, body: '#f1f2ee', door: '#3f9b35', stripes: [[2.0, 0.18, '#3f9b35']] },
    Thameslink: { ...L0, body: '#eceef0', door: '#d5017a', stripes: [[2.05, 0.12, '#d5017a']] },
    'Great Northern': { ...L0, body: '#eceef0', door: '#5c2d91', stripes: [[2.05, 0.12, '#5c2d91']] },
    'Gatwick Express': { ...L0, body: '#eceef0', door: '#d6001c', stripes: [[2.0, 0.2, '#d6001c']] },
    Southeastern: { ...L0, body: '#1d2a55', roof: '#4a5270', door: '#2aa7df', stripes: [[2.1, 0.08, '#2aa7df']] },
    'South Western Railway': { ...L0, body: '#1b2236', roof: '#4a5064', door: '#e3e6ec', stripes: [[1.7, 0.67, '#e3e6ec'], [1.66, 0.06, '#2f9fd8']] },
    GWR: { ...L0, body: '#0a493e', roof: '#3d4a47', band: '#08332c', door: '#0f5c4e', stripes: [[2.1, 0.1, '#b3a369']] },
    'Avanti West Coast': { ...L0, body: '#38454f', roof: '#5c6670', band: '#232b31', door: '#46535e', stripes: [[2.05, 0.15, '#00a39b']] },
    LNER: { ...L0, body: '#f2f2f2', door: '#e8e8e8', stripes: [[1.85, 0.22, '#ce0e2d']], front: YELLOW },
    CrossCountry: { ...L0, body: '#c6c8cc', roof: '#6d7278', band: '#661021', door: '#a8acb2', stripes: [[2.05, 0.12, '#661021']] },
    'East Midlands Railway': { ...L0, body: '#4c2a85', roof: '#5d5470', band: '#2f1a55', door: '#5e3a9b', stripes: [[2.05, 0.1, '#e6e1f0']] },
    'TransPennine Express': { ...L0, body: '#d9dde3', band: '#1c2128', door: '#09a4ec', stripes: [[1.9, 0.3, '#09a4ec']] },
    Northern: { ...L0, body: '#262a63', roof: '#55587e', door: '#e6e8ee', stripes: [[1.75, 0.62, '#e6e8ee'], [1.7, 0.06, '#6a63b0']] },
    ScotRail: { ...L0, body: '#1e467d', roof: '#4f6283', band: '#132c51', door: '#2a5a9c', stripes: [[2.05, 0.12, '#eef1f7']] },
    'Transport for Wales': { ...L0, body: '#d3d6da', roof: '#8d9298', door: '#e4002b', front: '#e4002b', stripes: [[2.2, 0.08, '#e4002b']] },
    'Chiltern Railways': { ...L0, body: '#e9ecef', door: '#1b9ad6', stripes: [[2.0, 0.15, '#1b9ad6']] },
    c2c: { ...L0, body: '#eceef0', door: '#b7007c', stripes: [[2.05, 0.12, '#b7007c']] },
    'Greater Anglia': { ...L0, body: '#eceef0', door: '#d70428', stripes: [[2.0, 0.2, '#d70428']] },
    'West Midlands Trains': { ...L0, body: '#e8761c', roof: '#6e5a48', door: '#d26812', stripes: [[2.2, 0.08, '#1c1c1c']] },
    'London Northwestern Railway': { ...L0, body: '#21493b', roof: '#5a6a62', door: '#2c5c4b', stripes: [[1.75, 0.62, '#9aa4a8']] },
    'Island Line': { ...L0, body: '#456a94', roof: '#b8bec6', door: '#557aa3', skirt: '#3a3f46', stripes: [[2.25, 0.05, YELLOW]] },
    Merseyrail: { ...L0, body: '#ffcd00', roof: '#9a9fa6', band: '#1c2026', door: '#f0b800', skirt: '#4a4f56', front: '#ffcd00', stripes: [[1.85, 0.5, '#5a5f66']] },
    'Hull Trains': { ...L0, body: '#1f2a4a', roof: '#4b5470', band: '#141b31', door: '#2a3760', stripes: [[2.05, 0.12, '#de005c']] },
    'Grand Central': { ...L0, body: '#1f1f22', roof: '#4a4a4f', band: '#101012', door: '#2b2b2f', stripes: [[2.05, 0.12, '#f47b20']] },
    Lumo: { ...L0, body: '#24356a', roof: '#4e5a7d', band: '#162248', door: '#2e4380', stripes: [[2.05, 0.12, '#7fc3f0']] },
    'Caledonian Sleeper': { ...L0, body: '#1f3a4d', roof: '#4b5c69', band: '#142734', door: '#2a4b63', stripes: [[2.05, 0.08, '#b59a5b']] },
    'Heathrow Express': { ...L0, body: '#3d2a4b', roof: '#5f5368', band: '#24182e', door: '#532e63', stripes: [[2.05, 0.1, '#c9c2d1']] },
    Eurostar: { ...L0, body: '#1b2a44', roof: '#4a5670', band: '#101a2e', door: '#24375a', stripes: [[2.0, 0.25, YELLOW]] },
    'Elizabeth line': { ...L0, body: '#eceef2', door: '#6950a1', stripes: [[2.05, 0.2, '#6950a1']] },
    'London Overground': { ...L0, body: '#eceef2', door: '#ee7c0e', skirt: '#1c3f94', stripes: [[2.05, 0.15, '#1c3f94']] },
    DLR: { ...L0, body: '#e9ebee', roof: '#b9bfc6', door: '#00a4a7', skirt: '#1c3f94', front: null, stripes: [[2.05, 0.12, '#dc241f']] },
    tube: { ...L0, body: '#f3f4f6', roof: '#c3c8ce', band: '#1d2228', door: '#dc241f', skirt: '#1c3f94', front: '#dc241f', stripes: [[1.85, 0.12, '#1c3f94']] },
    // Freight and locomotives
    'DB Cargo': { ...L0, body: '#cc0a1d', roof: '#6e3a3f', door: '#b00818', stripes: [] },
    Freightliner: { ...L0, body: '#00664a', roof: '#3d5a4f', door: '#005a40', stripes: [[2.05, 0.2, YELLOW]] },
    'GB Railfreight': { ...L0, body: '#14378a', roof: '#4c5a80', door: '#0f2e75', stripes: [[2.0, 0.3, '#f37021']] },
    'Direct Rail Services': { ...L0, body: '#0b3d91', roof: '#47587d', door: '#0a347c', stripes: [[2.1, 0.12, '#8fc2ea']] },
    'Colas Rail': { ...L0, body: '#f0b400', roof: '#6b6155', door: '#e0a800', stripes: [[1.7, 0.6, '#e2591a']] },
    'Rail Operations Group': { ...L0, body: '#3e3e42', roof: '#5a5a5f', door: '#333337', stripes: [[2.05, 0.15, '#e30613']] },
    default: { ...L0, body: '#c9cdd2', door: '#a9afb6', stripes: [] },
  };
  const TUBE_LINES = ['Bakerloo line', 'Central line', 'Jubilee line', 'Northern line', 'Piccadilly line', 'Victoria line', 'District line', 'Metropolitan line', 'Waterloo & City line', 'Circle line', 'Hammersmith & City line'];
  const BRAND_OF = { 'West Midlands Trains 350': 'London Northwestern Railway', 'West Midlands Trains 319': 'London Northwestern Railway' };
  const liveryOf = (op, cls) => LIVERIES[BRAND_OF[`${op} ${cls}`] ?? op] ?? (TUBE_LINES.includes(op) ? LIVERIES.tube : LIVERIES.default);

  // ---- Drawing ----
  const dark = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.42;
  };
  let uid = 0;
  function drawTrain(vehicles, opts = {}) {
    const k = opts.scale ?? 7; // px per metre
    const P = (d) => d.replace(/-?\d+(\.\d+)?/g, (n) => +(n * k).toFixed(2));
    const R = (x, y, w, h, r, fill, extra = '') => `<rect x="${(x * k).toFixed(2)}" y="${(y * k).toFixed(2)}" width="${(w * k).toFixed(2)}" height="${(h * k).toFixed(2)}" rx="${(r * k).toFixed(2)}" fill="${fill}" ${extra}/>`;
    const C = (x, y, r, fill) => `<circle cx="${(x * k).toFixed(2)}" cy="${(y * k).toFixed(2)}" r="${(r * k).toFixed(2)}" fill="${fill}"/>`;
    // A bogie: wheels at axle height, the frame across them, springs and axleboxes on it.
    const bogie = (c, h, wheels = 2) => {
      const axle = h + 0.62;
      const xs = wheels === 3 ? [-1.9, 0, 1.9] : [-1.3, 1.3];
      const half = Math.abs(xs[0]) + 0.75;
      let s = '';
      for (const d of xs) s += C(c + d, axle, 0.46, WHEEL) + C(c + d, axle, 0.2, '#555c64');
      s += R(c - half, axle - 0.34, half * 2, 0.36, 0.12, UNDER);
      for (const d of xs) s += R(c + d - 0.2, axle - 0.18, 0.4, 0.34, 0.06, '#3d434a');
      s += R(c - 0.45, h + 0.04, 0.9, axle - 0.34 - h - 0.04, 0.05, '#30353b');
      return s;
    };
    // Equipment under the floor, between the bogies.
    const underframe = (a, b, h, seed = 0) => {
      let s = '';
      const widths = [0.28, 0.18, 0.34, 0.2];
      let x = a;
      for (let i = 0; x < b - 0.4; i++) {
        const w = Math.min((b - a) * widths[(i + seed) % widths.length], b - x);
        const d = [0.5, 0.36, 0.44, 0.3][(i + seed) % 4];
        if (i % 3 !== 2) s += R(x, h + 0.02, w - 0.25, d, 0.05, i % 2 ? '#2f343a' : '#363c43');
        x += w;
      }
      return s;
    };
    const pantograph = (c) => R(c - 0.8, -0.16, 0.25, 0.16, 0.04, '#5d656e') + R(c + 0.55, -0.16, 0.25, 0.16, 0.04, '#5d656e')
      + `<g stroke="#737b85" stroke-width="${(0.14 * k).toFixed(2)}" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${P(`M${c - 0.55},-0.12 L${c + 0.75},-0.85 L${c - 0.15},-1.38`)}"/><path d="${P(`M${c - 0.8},-1.28 Q${c - 0.75},-1.42 ${c - 0.55},-1.42 H${c + 0.25} Q${c + 0.45},-1.42 ${c + 0.5},-1.28`)}" stroke-width="${(0.18 * k).toFixed(2)}"/></g>`;

    function windows(from, to, doors, spec, lv, h) {
      const W = spec.win;
      if (!W || W.style === 'none') return '';
      const top = W.top ?? (spec.tube ? 0.5 : 0.6);
      const wh = W.h ?? (spec.tube ? 1.0 : 0.9);
      let s = '';
      // On a dark body, a thin light frame keeps the windows readable.
      const frame = dark(lv.body) && W.style !== 'band' ? `stroke="#ffffff" stroke-opacity=".35" stroke-width="${(0.07 * k).toFixed(2)}"` : '';
      if (W.style === 'band') s += R(from, top - 0.12, to - from, wh + 0.24, 0.05, lv.band, dark(lv.body) ? `stroke="#ffffff" stroke-opacity=".22" stroke-width="${(0.06 * k).toFixed(2)}"` : '');
      const edges = [from, ...doors.flatMap(([c, w]) => [c - w / 2 - 0.3, c + w / 2 + 0.3]), to].sort((a, b) => a - b);
      for (let i = 0; i + 1 < edges.length; i += 2) {
        const a = Math.max(edges[i], from); const b = Math.min(edges[i + 1], to);
        const n = Math.floor((b - a + W.gap) / (W.w + W.gap));
        if (n < 1) continue;
        const off = a + ((b - a) - (n * W.w + (n - 1) * W.gap)) / 2;
        for (let j = 0; j < n; j++) {
          const wx = off + j * (W.w + W.gap);
          s += R(wx, top, W.w, wh, W.style === 'tube' ? 0.22 : 0.14, GLASS, frame);
          s += R(wx + 0.12, top + 0.1, W.w - 0.24, 0.09, 0.04, GLASS_LIT);
        }
      }
      return s;
    }

    function doorsAt(doors, spec, lv, h) {
      let s = '';
      for (const [c, w, leaves] of doors) {
        const x = c - w / 2;
        s += R(x, 0.3, w, h - 0.72, 0.06, lv.door);
        const glassTop = spec.tube ? 0.5 : 0.55; const glassH = spec.tube ? 1.05 : 0.85;
        for (let i = 0; i < leaves; i++) s += R(x + 0.12 + (i * w) / leaves, glassTop, w / leaves - 0.24, glassH, 0.08, GLASS);
        if (leaves === 2) s += `<line x1="${c * k}" y1="${0.35 * k}" x2="${c * k}" y2="${(h - 0.45) * k}" stroke="#000" stroke-opacity=".25" stroke-width="${(0.1 * k).toFixed(2)}"/>`;
      }
      return s;
    }

    function vehicle(v, ox) {
      const spec = CLASSES[v.cls];
      const lv = v.livery ?? liveryOf(v.op ?? spec.op, v.cls);
      const L = spec.len;
      const h = spec.h ?? 2.75;
      const id = `tv${uid++}`;
      if (spec.kind === 'wagon') return { s: `<g transform="translate(${(ox * k).toFixed(2)},0)">${wagon(spec, v, h, L)}</g>`, len: L };
      // A cab at the front; at the back too on a single car or a locomotive.
      const nose = v.cab ? NOSES[spec.nose] : null;
      const twoEnded = spec.kind === 'loco' ? (spec.bothCabs || spec.backNose) : v.single;
      const rearNose = twoEnded ? NOSES[spec.backNose ?? spec.nose] : null;
      const r = spec.tube ? 0.45 : 0.15;
      const box = `M${r},0 L${L - r},0 Q${L},0 ${L},${r} L${L},${h} L0,${h} L0,${r} Q0,0 ${r},0 Z`;
      const shape = nose ? nose.shape(L, h) : box;
      const rearShape = rearNose ? rearNose.shape(L, h) : box;
      const mirror = `transform="translate(${(L * k).toFixed(2)},0) scale(-1,1)"`;
      let s = `<clipPath id="${id}a"><path d="${P(shape)}"/></clipPath><clipPath id="${id}b"><path d="${P(rearShape)}" ${rearNose ? mirror : ''}/></clipPath>`;
      // Paint: body, roof, stripes, skirt, warning panels; inside both ends' outlines.
      let paint = R(-0.1, -0.1, L + 0.2, h + 0.2, 0, lv.body) + R(0, 0, L, spec.tube ? 0.4 : 0.22, 0, lv.roof);
      for (const [y, sh, col] of lv.stripes ?? []) paint += R(0, y * (h / 2.75), L, sh, 0, col);
      paint += R(0, h - 0.38, L, 0.38, 0, lv.skirt);
      if (nose && lv.front && nose.front) paint += `<path d="${P(nose.front(h))}" fill="${lv.front}"/>`;
      if (rearNose && lv.front && rearNose.front) paint += `<path d="${P(rearNose.front(h))}" fill="${lv.front}" ${mirror}/>`;
      s += `<g clip-path="url(#${id}a)"><g clip-path="url(#${id}b)">${paint}</g></g>`;
      const cabEnd = nose ? nose.cab + 0.3 : 0.35;
      const backEnd = rearNose ? L - rearNose.cab - 0.3 : L - 0.35;
      if (spec.kind === 'loco') {
        s += locoSide(spec, lv, h, L, cabEnd, backEnd);
      } else {
        let doors = (spec.doors ?? []).map((f) => [f * L, spec.doorW ?? 1.4, spec.leaves ?? 2])
          .filter(([c, w]) => c - w / 2 > cabEnd + 0.2 && c + w / 2 < backEnd - 0.2);
        if (spec.kind !== 'coach' && !spec.driverless) {
          if (nose) doors.unshift([cabEnd + 0.45, 0.65, 1]);
          if (rearNose) doors.push([backEnd - 0.45, 0.65, 1]);
        }
        if (spec.kind === 'coach' && spec.cab) doors = [[L - 1.5, 1.2, 1]];
        s += windows(cabEnd, backEnd, doors, spec, lv, h) + doorsAt(doors, spec, lv, h);
        if (spec.kind === 'coach' && spec.cab) s += R(cabEnd + 0.4, 0.55, 0.7, 0.6, 0.08, GLASS);
      }
      const screenOf = (n) => (n.mask ? `<path d="${P(n.screen)}" fill="${n.mask}" stroke="${n.mask}" stroke-width="${(0.3 * k).toFixed(2)}" stroke-linejoin="round"/>` : '')
        + `<path d="${P(n.screen)}" fill="${GLASS}"/>` + (lv.front !== null || spec.kind === 'loco' ? C(n.light[0], n.light[1] * (h / 2.75), 0.13, '#fff4bf') : '');
      if (nose) s += screenOf(nose);
      if (rearNose) s += `<g ${mirror}>${screenOf(rearNose)}</g>`;
      // Outline: each end's, cut to the other's.
      const line = `fill="none" stroke="#000" stroke-opacity=".3" stroke-width="${(0.1 * k).toFixed(2)}"`;
      s += `<g clip-path="url(#${id}b)"><path d="${P(shape)}" ${line}/></g>`;
      if (rearNose) s += `<g clip-path="url(#${id}a)"><path d="${P(rearShape)}" ${mirror} ${line}/></g>`;
      // Roof and running gear.
      if (v.pan) s += pantograph(L / 2);
      if (spec.kind !== 'loco' && (spec.power === 'diesel' || spec.power === 'bimode') && !v.trailer) s += R(L * 0.62, -0.18, 0.5, 0.18, 0.05, '#4a5058');
      if (spec.kind !== 'loco' && !spec.tube && spec.power !== 'dc' && !spec.driverless) s += R(L * 0.3, -0.1, 2.2, 0.12, 0.06, '#7d858d');
      if (spec.kind === 'loco') {
        const six = ['66', '70', '59', '60', '92'].includes(v.cls);
        s += underframe(6.0, L - 6.0, h, 1) + [3.2, L - 3.2].map((c) => bogie(c, h, six ? 3 : 2)).join('');
      } else {
        if (!spec.tube) s += underframe(5.2, L - 5.2, h, v.i ?? 0);
        if (spec.jacobs) {
          if (v.first !== false) s += bogie(nose ? 2.8 : 1.6, h);
          s += bogie(v.last ? L - (rearNose || (v.flip && nose) ? 2.8 : 1.6) : L + 0.15, h);
        } else {
          const inset = spec.tube ? 2.2 : spec.kind === 'coach' ? 2.8 : 2.9;
          s += bogie(inset, h) + bogie(L - inset, h);
        }
      }
      const g = v.flip ? `<g ${mirror}>${s}</g>` : s;
      return { s: `<g transform="translate(${(ox * k).toFixed(2)},0)">${g}</g>`, len: L };
    }

    function locoSide(spec, lv, h, L, cabEnd, back) {
      let s = '';
      if (spec.hst) {
        s += R(6.3, 0.35, 0.7, h - 0.8, 0.05, lv.door) + R(6.45, 0.55, 0.4, 0.6, 0.08, GLASS);
        for (let i = 0; i < 6; i++) s += R(8.2 + i * 1.3, 0.4, 0.95, 1.3, 0.05, '#000', 'opacity=".22"');
        s += R(L - 1.4, 0.4, 0.8, 0.6, 0.08, GLASS) + R(9.5, -0.25, 0.5, 0.25, 0.05, '#4a5058');
        return s;
      }
      // Cab side windows and doors at each cab, grilles between.
      s += R(cabEnd + 0.1, 0.4, 0.6, 0.55, 0.06, GLASS) + R(cabEnd + 0.8, 0.3, 0.6, h - 0.75, 0.05, lv.door);
      if (spec.bothCabs || spec.backNose) s += R(back - 0.7, 0.4, 0.6, 0.55, 0.06, GLASS) + R(back - 1.4, 0.3, 0.6, h - 0.75, 0.05, lv.door);
      const g0 = cabEnd + 1.8; const g1 = back - 1.8;
      const n = Math.max(2, Math.floor((g1 - g0) / 1.3));
      const gw = (g1 - g0) / n;
      for (let i = 0; i < n; i++) s += R(g0 + i * gw + 0.12, 0.35, gw - 0.24, 1.15, 0.05, lv.grille ?? '#000', 'opacity=".2"');
      s += R(g0, 1.62, g1 - g0, 0.06, 0, '#000', 'opacity=".15"');
      if (spec.power === 'ac' || spec.power === 'dual') s += pantograph(L * 0.55);
      if (spec.power === 'diesel') s += R(L * 0.45, -0.2, 0.6, 0.2, 0.05, '#4a5058');
      return s;
    }

    function wagon(spec, v, h, L) {
      const deck = h - 0.25;
      let s = R(0, deck, L, 0.3, 0.04, UNDER);
      // Shipping lines' muted colours; which box goes where varies along the train.
      const colors = v.colors ?? ['#536f85', '#8a4c40', '#c8c2b4', '#5f6b55', '#d6d8db', '#33414e', '#9a7a4a'];
      const pick = (n) => colors[(Math.imul(n + 1, 2654435761) >>> 0) % colors.length];
      if (spec.load === 'containers') {
        // A flat wagon: its frame, then two 40 ft boxes, standard or high cube, now and then a slot empty.
        s = R(0.2, deck - 0.05, L - 0.4, 0.35, 0.04, UNDER) + R(0.2, deck + 0.3, L - 0.4, 0.08, 0, '#1d2126');
        const w = (L - 1.0) / 2;
        for (let i = 0; i < 2; i++) {
          const n = (v.i ?? 0) * 2 + i;
          if (n % 9 === 7) continue;
          const x = 0.5 + i * w;
          const top = n % 3 === 0 ? 0.25 : 0.55;
          const col = pick(n);
          s += R(x + 0.1, top, w - 0.2, deck - 0.05 - top, 0.04, col);
          s += R(x + 0.1, top, w - 0.2, 0.12, 0.02, '#000', 'opacity=".18"');
          for (let j = 1; j < 16; j++) {
            const lx = (x + 0.1 + (j * (w - 0.2)) / 16) * k;
            s += `<line x1="${lx.toFixed(2)}" y1="${((top + 0.18) * k).toFixed(2)}" x2="${lx.toFixed(2)}" y2="${((deck - 0.12) * k).toFixed(2)}" stroke="#000" stroke-opacity=".09" stroke-width="${(0.05 * k).toFixed(2)}"/>`;
          }
          s += R(x + 0.1 + (i ? w - 0.55 : 0.05), top + 0.15, 0.4, deck - top - 0.35, 0.02, '#000', 'opacity=".12"');
        }
      } else if (spec.load === 'hopper') {
        s += `<path d="${P(`M0.4,0.5 L${L - 0.4},0.5 L${L - 0.4},${deck - 0.6} L${L - 2.5},${deck} L2.5,${deck} L0.4,${deck - 0.6} Z`)}" fill="${v.op === 'Freightliner' ? '#6c7a6e' : '#7d6a5a'}"/>`;
        for (let j = 1; j < 6; j++) s += R((j * L) / 6 - 0.06, 0.35, 0.12, deck - 1.0, 0, '#000', 'opacity=".2"');
      } else if (spec.load === 'tank') {
        s += R(0.8, 0.5, L - 1.6, deck - 0.6, (deck - 0.6) / 2 / 1, '#1f2328') + R(L / 2 - 0.4, 0.3, 0.8, 0.25, 0.05, '#1f2328');
      } else {
        s += R(0.4, 0.4, L - 0.8, deck - 0.4, 0.08, '#6f7a84');
        s += R(L / 2 - 1.2, 0.4, 2.4, deck - 0.6, 0.04, '#000', 'opacity=".12"');
      }
      const inset = 2.6;
      s += bogie(inset, h) + bogie(L - inset, h);
      return s;
    }

    let x = 0.1; let s = ''; let hmax = 0;
    vehicles.forEach((v, i) => {
      const spec = CLASSES[v.cls];
      if (i && spec.kind !== 'wagon' && CLASSES[vehicles[i - 1].cls].kind !== 'wagon' && !spec.jacobs) s += R(x - 0.3, 0.6, 0.3, 1.7, 0, '#454b53');
      if (i && (spec.kind === 'wagon' || CLASSES[vehicles[i - 1].cls].kind === 'wagon')) s += R(x - 0.4, (spec.h ?? 2.75) - 0.15, 0.4, 0.12, 0, UNDER);
      const out = vehicle({ ...v, i }, x);
      s += out.s;
      x += out.len + (spec.jacobs ? 0.15 : 0.3);
      hmax = Math.max(hmax, spec.h ?? 2.75);
    });
    // Headroom for a pantograph only when one is drawn.
    const raised = vehicles.some((v) => v.pan || (CLASSES[v.cls].kind === 'loco' && ['ac', 'dual'].includes(CLASSES[v.cls].power)));
    const top = raised ? -1.6 : -0.35;
    const w = x * k; const ht = (hmax + 1.3 - top) * k;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${top * k} ${w.toFixed(1)} ${ht.toFixed(1)}" width="${w.toFixed(0)}" height="${ht.toFixed(0)}" role="img">${s}</svg>`;
  }

  /** A unit of a class, as vehicles: cabs at both ends, pantographs where they go. */
  function unitOf(cls, cars, op) {
    const spec = CLASSES[cls];
    const n = cars ?? spec.cars ?? 4;
    const pans = spec.power === 'ac' || spec.power === 'dual' ? [n > 5 ? Math.floor(n / 2) - 1 : Math.min(1, n - 1)] : [];
    return Array.from({ length: n }, (_, i) => ({
      cls, op, cab: i === 0 || i === n - 1, rear: i === n - 1 && n > 1, flip: i === n - 1 && n > 1, pan: pans.includes(i), first: i === 0, last: i === n - 1,
    })).map((v) => (n === 1 ? { ...v, cab: true, single: true, flip: false, rear: false } : v));
  }

  root.StockArt = { NOSES, CLASSES, LIVERIES, liveryOf, drawTrain, unitOf };
})(typeof window !== 'undefined' ? window : globalThis);
