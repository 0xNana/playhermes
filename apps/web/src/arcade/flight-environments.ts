export const flightEnvironments = {
  goldenHour: {
    name: "Golden Hour",
    sky: "radial-gradient(ellipse at 72% 51%, #ffd794, #de8659 24%, transparent 55%), linear-gradient(180deg, #34243b, #875268 39%, #c68762 63%, #503845)",
    fog: [0xb96e50, 0.008],
    ambient: [0xffdec4, 1.15],
    sun: [0xffb673, 3.15],
    terrain: [0x291e20, 0x805649],
    scenery: {
      zenith: 0x3d263f,
      horizon: 0xee8252,
      cloud: 0x432b33,
      sun: 0xffad57,
      sea: 0x493432,
      sunStrength: 1.65,
    },
  },
  clearDay: {
    name: "Clear Day",
    sky: "radial-gradient(ellipse at 76% 52%, #d6edec, transparent 52%), linear-gradient(180deg, #28517f, #5b97bd 45%, #a9cdda 65%, #477083)",
    fog: [0x83b1c6, 0.007],
    ambient: [0xe1f2ff, 2.2],
    sun: [0xfff3d4, 3.05],
    terrain: [0x364845, 0x728772],
    scenery: {
      zenith: 0x3d80bd,
      horizon: 0xa9cdda,
      cloud: 0xd5e6ea,
      sun: 0xffe4b3,
      sea: 0x28677b,
      sunStrength: 0.9,
    },
  },
  blueHour: {
    name: "Blue Hour",
    sky: "radial-gradient(ellipse at 64% 62%, #b88186, transparent 55%), linear-gradient(180deg, #111b39, #365580 43%, #7485a4 63%, #263b56)",
    fog: [0x455b7b, 0.009],
    ambient: [0xc9e3ff, 2.15],
    sun: [0xffcc9b, 2.9],
    terrain: [0x223548, 0x647087],
    scenery: {
      zenith: 0x101c42,
      horizon: 0x7b6d92,
      cloud: 0x2e4063,
      sun: 0xd6dcff,
      sea: 0x203b58,
      sunStrength: 0.26,
    },
  },
} as const;

export type FlightEnvironment =
  (typeof flightEnvironments)[keyof typeof flightEnvironments];
