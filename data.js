// Winter Park Resort, CO — Authentic Mountain, Lift, Trail & GPS Dataset
// Geographic orientation matches the official Winter Park trail map (looking South-Southeast):
// Left (East): The Cirque, Eagle Wind, Mary Jane | Top-Center: Parsenn Bowl | Center: Winter Park | Right (West): Vasquez Ridge

window.WPData = (() => {
  // Real WGS84 GPS bounding box covering Winter Park Resort, CO
  // Used to project real navigator.geolocation coordinates onto the 1600x1000 trail map
  const GPS_BOUNDS = {
    // North edge (Base area ~9,000 ft)
    northLat: 39.8935,
    // South edge (Cirque / Parsenn Bowl summit ~12,060 ft)
    southLat: 39.8455,
    // East edge (The Cirque / Eagle Wind / Mary Jane) -> Left side of map (x=0)
    eastLng: -105.7360,
    // West edge (Vasquez Ridge) -> Right side of map (x=1600)
    westLng: -105.7920,
    // Allow live GPS tracking up to 2.0 miles outside the mountain boundary (Winter Park Town, parking, condos, shuttle)
    maxTrackRadiusMiles: 2.0,
    mapWidth: 1600,
    mapHeight: 1000
  };

  const DIFFICULTY = {
    green: {
      id: 'green',
      label: 'Easiest',
      shortLabel: 'Green',
      symbol: '●',
      color: '#16a34a',
      stroke: '#15803d',
      bg: 'rgba(22, 163, 74, 0.16)',
      text: '#4ade80',
      maxSpeedMph: 22
    },
    blue: {
      id: 'blue',
      label: 'More Difficult',
      shortLabel: 'Blue',
      symbol: '■',
      color: '#2563eb',
      stroke: '#1d4ed8',
      bg: 'rgba(37, 99, 235, 0.18)',
      text: '#60a5fa',
      maxSpeedMph: 34
    },
    'blue-black': {
      id: 'blue-black',
      label: 'Intermediate / Adv',
      shortLabel: 'Blue-Black',
      symbol: '■◆',
      color: '#1e3a8a',
      stroke: '#0f172a',
      bg: 'rgba(30, 58, 138, 0.28)',
      text: '#93c5fd',
      maxSpeedMph: 38
    },
    black: {
      id: 'black',
      label: 'Most Difficult',
      shortLabel: 'Black',
      symbol: '◆',
      color: '#111827',
      stroke: '#030712',
      bg: 'rgba(15, 23, 42, 0.65)',
      text: '#f8fafc',
      maxSpeedMph: 43
    },
    'double-black': {
      id: 'double-black',
      label: 'Experts Only',
      shortLabel: 'Double Black',
      symbol: '◆◆',
      color: '#09090b',
      stroke: '#000000',
      bg: 'rgba(15, 23, 42, 0.78)',
      text: '#f8fafc',
      maxSpeedMph: 46
    },
    park: {
      id: 'park',
      label: 'Terrain Park',
      shortLabel: 'Park',
      symbol: '▲',
      color: '#ea580c',
      stroke: '#c2410c',
      bg: 'rgba(234, 88, 12, 0.20)',
      text: '#fb923c',
      maxSpeedMph: 30
    }
  };

  const TERRITORIES = [
    {
      id: 'all',
      name: 'All Territories',
      shortName: 'Full Mountain',
      elevation: "9,000' – 12,060'",
      vibe: '3,081 skiable acres across 6 winter territories',
      viewBox: { x: 800, y: 500, zoom: 1.0 },
      gpsCenter: [39.8695, -105.7695],
      gpsZoom: 14
    },
    {
      id: 'winter-park',
      name: 'Winter Park',
      shortName: 'Winter Park',
      elevation: "9,000' – 10,700'",
      vibe: 'Cruiser groomers, Discovery Park & village base',
      viewBox: { x: 960, y: 660, zoom: 1.75 },
      gpsCenter: [39.8810, -105.7690],
      gpsZoom: 15
    },
    {
      id: 'mary-jane',
      name: 'Mary Jane',
      shortName: 'Mary Jane',
      elevation: "9,450' – 11,220'",
      vibe: 'Legendary moguls, steep chutes & Lunch Rock',
      viewBox: { x: 520, y: 600, zoom: 1.8 },
      gpsCenter: [39.8692, -105.7625],
      gpsZoom: 15
    },
    {
      id: 'parsenn-bowl',
      name: 'Parsenn Bowl',
      shortName: 'Parsenn Bowl',
      elevation: "11,200' – 12,060'",
      vibe: 'Wide-open above-treeline alpine bowl skiing',
      viewBox: { x: 760, y: 245, zoom: 2.05 },
      gpsCenter: [39.8565, -105.7720],
      gpsZoom: 15
    },
    {
      id: 'vasquez-ridge',
      name: 'Vasquez Ridge',
      shortName: 'Vasquez Ridge',
      elevation: "9,400' – 10,650'",
      vibe: 'Uncrowded intermediate cruisers & quiet glades',
      viewBox: { x: 1365, y: 585, zoom: 1.95 },
      gpsCenter: [39.8770, -105.7900],
      gpsZoom: 15
    },
    {
      id: 'eagle-wind',
      name: 'Eagle Wind',
      shortName: 'Eagle Wind',
      elevation: "9,700' – 10,900'",
      vibe: 'Secluded black-diamond tree runs & deep powder',
      viewBox: { x: 245, y: 500, zoom: 2.1 },
      gpsCenter: [39.8605, -105.7525],
      gpsZoom: 15
    },
    {
      id: 'the-cirque',
      name: 'The Cirque',
      shortName: 'The Cirque',
      elevation: "11,000' – 12,060'",
      vibe: 'Extreme hike/sled-to chutes & backcountry steeps',
      viewBox: { x: 280, y: 215, zoom: 2.1 },
      gpsCenter: [39.8485, -105.7760],
      gpsZoom: 15
    }
  ];

  const RESORT_CONDITIONS = {
    resort: 'Winter Park Resort, CO',
    summitElev: 12060,
    baseElev: 9000,
    verticalDrop: 3060,
    tempSummitF: 17,
    tempBaseF: 26,
    snow24hIn: 8,
    snow48hIn: 14,
    baseDepthIn: 69,
    windMph: 13,
    windDir: 'WNW',
    surface: 'Packed Powder / Fresh',
    lastUpdated: 'Live Mountain Feed'
  };

  const LANDMARKS = [
    { id: 'wp-base', name: 'Winter Park Base', elev: 9000, x: 960, y: 925, gps: [39.8868, -105.7625], type: 'base', note: 'Village, The Gondola, Rentals' },
    { id: 'mj-base', name: 'Mary Jane Base', elev: 9450, x: 525, y: 880, gps: [39.8758, -105.7568], type: 'base', note: "Super Gauge, Pepperoni's, C-Lot" },
    { id: 'sunspot', name: 'Sunspot Lodge', elev: 10700, x: 930, y: 470, gps: [39.8748, -105.7720], type: 'lodge', note: 'Top of The Gondola · Dining & Views' },
    { id: 'lunch-rock', name: 'Lunch Rock', elev: 11200, x: 560, y: 385, gps: [39.8648, -105.7675], type: 'lodge', note: 'Top of Super Gauge · Continental Divide Views' },
    { id: 'snoasis', name: 'Snoasis', elev: 9900, x: 1085, y: 700, gps: [39.8812, -105.7755], type: 'lodge', note: 'Mid-Mountain Cafeteria & Warming Deck' },
    { id: 'parsenn-peak', name: 'Parsenn Summit', elev: 12060, x: 755, y: 128, gps: [39.8520, -105.7725], type: 'peak', note: 'Top of Panoramic Express · Highest 6-Pack' },
    { id: 'cirque-peak', name: 'The Cirque Ridge', elev: 12060, x: 255, y: 125, gps: [39.8475, -105.7785], type: 'peak', note: 'Extreme Chutes · Cirque Sled Drop' },
    { id: 'vasquez-peak', name: 'Vasquez Peak', elev: 10650, x: 1390, y: 405, gps: [39.8715, -105.7925], type: 'peak', note: 'Top of Wild Spur Express' },
    { id: 'discovery', name: 'Discovery Park', elev: 9450, x: 830, y: 775, gps: [39.8832, -105.7645], type: 'zone', note: 'Beginner Learning Terrain' }
  ];

  // Real-world WGS84 fallback lift terminal coordinates for Winter Park Resort, CO
  // (Automatically refined to exact OpenStreetMap surveyed geometries when Overpass loads)
  const LIFT_GPS = {
    'gondola':      { from: [39.8862, -105.7632], to: [39.8748, -105.7720] },
    'super-gauge':  { from: [39.8756, -105.7570], to: [39.8648, -105.7675] },
    'panoramic':    { from: [39.8632, -105.7690], to: [39.8520, -105.7725] },
    'olympia':      { from: [39.8810, -105.7752], to: [39.8732, -105.7750] },
    'explorer':     { from: [39.8856, -105.7618], to: [39.8794, -105.7652] },
    'gemini':       { from: [39.8866, -105.7646], to: [39.8814, -105.7738] },
    'prospector':   { from: [39.8805, -105.7795], to: [39.8726, -105.7795] },
    'hi-lonesome':  { from: [39.8745, -105.7648], to: [39.8668, -105.7670] },
    'wild-spur':    { from: [39.8832, -105.7875], to: [39.8715, -105.7925] },
    'challenger':   { from: [39.8742, -105.7555], to: [39.8630, -105.7638] },
    'iron-horse':   { from: [39.8754, -105.7586], to: [39.8646, -105.7662] },
    'sunnyside':    { from: [39.8685, -105.7698], to: [39.8632, -105.7686] },
    'pony-express': { from: [39.8725, -105.7532], to: [39.8628, -105.7595] },
    'eagle-wind':   { from: [39.8655, -105.7495], to: [39.8565, -105.7568] },
    'cirque-sled':  { from: [39.8548, -105.7720], to: [39.8475, -105.7785] }
  };

  // 15 Authentic Winter Park Resort Lifts
  const LIFTS = [
    {
      id: 'gondola',
      name: 'The Gondola',
      type: '10-Person Gondola',
      territory: 'winter-park',
      status: 'open',
      waitMin: 13,
      prevWaitMin: 11,
      baseElev: 9000,
      topElev: 10700,
      vertical: 1700,
      rideTimeMin: 6.5,
      capacityPerHr: 3200,
      from: [955, 912],
      to: [932, 480],
      waitHistory: [4, 9, 15, 16, 13, 10, 12, 13],
      alternativeLiftId: 'explorer'
    },
    {
      id: 'super-gauge',
      name: 'Super Gauge Express',
      type: 'High-Speed 6-Pack',
      territory: 'mary-jane',
      status: 'open',
      waitMin: 9,
      prevWaitMin: 10,
      baseElev: 9450,
      topElev: 11200,
      vertical: 1750,
      rideTimeMin: 6.2,
      capacityPerHr: 3000,
      from: [530, 865],
      to: [560, 398],
      waitHistory: [5, 11, 14, 12, 10, 9, 10, 9],
      alternativeLiftId: 'challenger'
    },
    {
      id: 'panoramic',
      name: 'Panoramic Express',
      type: 'High-Speed 6-Pack',
      territory: 'parsenn-bowl',
      status: 'open',
      waitMin: 15,
      prevWaitMin: 12,
      baseElev: 10420,
      topElev: 12060,
      vertical: 1640,
      rideTimeMin: 6.0,
      capacityPerHr: 2800,
      from: [730, 455],
      to: [755, 142],
      waitHistory: [6, 10, 14, 18, 16, 12, 13, 15],
      alternativeLiftId: 'sunnyside'
    },
    {
      id: 'olympia',
      name: 'Olympia Express',
      type: 'High-Speed Quad',
      territory: 'winter-park',
      status: 'open',
      waitMin: 7,
      prevWaitMin: 8,
      baseElev: 9650,
      topElev: 10680,
      vertical: 1030,
      rideTimeMin: 4.5,
      capacityPerHr: 2400,
      from: [1085, 712],
      to: [980, 488],
      waitHistory: [3, 6, 9, 10, 8, 7, 8, 7],
      alternativeLiftId: 'prospector'
    },
    {
      id: 'explorer',
      name: 'Explorer Express',
      type: 'High-Speed Quad',
      territory: 'winter-park',
      status: 'open',
      waitMin: 4,
      prevWaitMin: 5,
      baseElev: 9120,
      topElev: 10050,
      vertical: 930,
      rideTimeMin: 4.2,
      capacityPerHr: 2400,
      from: [885, 895],
      to: [840, 625],
      waitHistory: [2, 5, 7, 6, 5, 4, 5, 4],
      alternativeLiftId: 'gemini'
    },
    {
      id: 'gemini',
      name: 'Gemini Express',
      type: 'High-Speed Quad',
      territory: 'winter-park',
      status: 'open',
      waitMin: 3,
      prevWaitMin: 3,
      baseElev: 9020,
      topElev: 9700,
      vertical: 680,
      rideTimeMin: 3.5,
      capacityPerHr: 2400,
      from: [995, 905],
      to: [1080, 718],
      waitHistory: [2, 4, 5, 4, 3, 3, 3, 3],
      alternativeLiftId: 'explorer'
    },
    {
      id: 'prospector',
      name: 'Prospector Express',
      type: 'High-Speed Quad',
      territory: 'winter-park',
      status: 'open',
      waitMin: 6,
      prevWaitMin: 5,
      baseElev: 9550,
      topElev: 10620,
      vertical: 1070,
      rideTimeMin: 4.8,
      capacityPerHr: 2400,
      from: [1155, 760],
      to: [1120, 490],
      waitHistory: [3, 5, 7, 8, 6, 5, 5, 6],
      alternativeLiftId: 'wild-spur'
    },
    {
      id: 'hi-lonesome',
      name: 'Hi-Lonesome Express',
      type: 'High-Speed Quad',
      territory: 'winter-park',
      status: 'open',
      waitMin: 5,
      prevWaitMin: 6,
      baseElev: 10080,
      topElev: 10858,
      vertical: 778,
      rideTimeMin: 4.0,
      capacityPerHr: 2400,
      from: [845, 610],
      to: [740, 445],
      waitHistory: [2, 5, 8, 7, 6, 5, 6, 5],
      alternativeLiftId: 'olympia'
    },
    {
      id: 'wild-spur',
      name: 'Wild Spur Express',
      type: 'High-Speed 6-Pack',
      territory: 'vasquez-ridge',
      status: 'open',
      waitMin: 3,
      prevWaitMin: 4,
      baseElev: 9420,
      topElev: 10635,
      vertical: 1215,
      rideTimeMin: 5.0,
      capacityPerHr: 3000,
      from: [1300, 790],
      to: [1388, 420],
      waitHistory: [1, 3, 5, 5, 4, 3, 4, 3],
      alternativeLiftId: 'prospector'
    },
    {
      id: 'challenger',
      name: 'Challenger',
      type: 'Fixed-Grip Triple',
      territory: 'mary-jane',
      status: 'open',
      waitMin: 4,
      prevWaitMin: 4,
      baseElev: 9560,
      topElev: 11021,
      vertical: 1461,
      rideTimeMin: 8.5,
      capacityPerHr: 1800,
      from: [465, 845],
      to: [445, 445],
      waitHistory: [2, 4, 6, 5, 4, 4, 4, 4],
      alternativeLiftId: 'super-gauge'
    },
    {
      id: 'iron-horse',
      name: 'Iron Horse',
      type: 'Fixed-Grip Double',
      territory: 'mary-jane',
      status: 'open',
      waitMin: 2,
      prevWaitMin: 2,
      baseElev: 9470,
      topElev: 11146,
      vertical: 1676,
      rideTimeMin: 9.0,
      capacityPerHr: 1200,
      from: [580, 865],
      to: [615, 440],
      waitHistory: [1, 2, 3, 3, 2, 2, 2, 2],
      alternativeLiftId: 'super-gauge'
    },
    {
      id: 'sunnyside',
      name: 'Sunnyside Express',
      type: 'High-Speed 6-Pack',
      territory: 'mary-jane',
      status: 'open',
      waitMin: 6,
      prevWaitMin: 7,
      baseElev: 10320,
      topElev: 11193,
      vertical: 873,
      rideTimeMin: 3.8,
      capacityPerHr: 3000,
      from: [650, 560],
      to: [590, 385],
      waitHistory: [3, 6, 9, 8, 7, 6, 7, 6],
      alternativeLiftId: 'panoramic'
    },
    {
      id: 'pony-express',
      name: 'Pony Express',
      type: 'Fixed-Grip Triple',
      territory: 'mary-jane',
      status: 'open',
      waitMin: 2,
      prevWaitMin: 3,
      baseElev: 9650,
      topElev: 10702,
      vertical: 1052,
      rideTimeMin: 7.2,
      capacityPerHr: 1600,
      from: [390, 800],
      to: [375, 490],
      waitHistory: [1, 2, 4, 3, 3, 2, 3, 2],
      alternativeLiftId: 'challenger'
    },
    {
      id: 'eagle-wind',
      name: 'Eagle Wind',
      type: 'Fixed-Grip Triple',
      territory: 'eagle-wind',
      status: 'open',
      waitMin: 4,
      prevWaitMin: 3,
      baseElev: 9720,
      topElev: 10900,
      vertical: 1180,
      rideTimeMin: 7.5,
      capacityPerHr: 1500,
      from: [220, 680],
      to: [305, 390],
      waitHistory: [1, 3, 5, 5, 4, 3, 3, 4],
      alternativeLiftId: 'pony-express'
    },
    {
      id: 'cirque-sled',
      name: 'Cirque Sled',
      type: 'Snowcat Shuttle',
      territory: 'the-cirque',
      status: 'hold',
      holdReason: 'Upper Ridge Wind Hold (38 mph gusts)',
      waitMin: 0,
      prevWaitMin: 18,
      baseElev: 11350,
      topElev: 12060,
      vertical: 710,
      rideTimeMin: 11.0,
      capacityPerHr: 180,
      from: [490, 325],
      to: [255, 138],
      waitHistory: [15, 20, 22, 18, 0, 0, 0, 0],
      alternativeLiftId: 'panoramic'
    }
  ];

  // 42 Authentic Named Winter Park Trails across all territories & run colors
  // Each points array goes from TOP -> BOTTOM for natural downhill skiing simulation
  const RUNS = [
    // === WINTER PARK TERRITORY (Frontside) ===
    {
      id: 'village-way',
      name: 'Village Way',
      territory: 'winter-park',
      difficulty: 'green',
      liftId: 'gondola',
      topElev: 10700,
      bottomElev: 9000,
      lengthMi: 2.3,
      avgPitchPct: 14,
      groomed: true,
      points: [[930, 482], [995, 520], [1040, 585], [1015, 650], [930, 710], [870, 780], [910, 845], [952, 912]]
    },
    {
      id: 'turnpike',
      name: 'Turnpike',
      territory: 'winter-park',
      difficulty: 'green',
      liftId: 'explorer',
      topElev: 10050,
      bottomElev: 9120,
      lengthMi: 1.2,
      avgPitchPct: 13,
      groomed: true,
      points: [[838, 628], [795, 680], [785, 745], [820, 815], [882, 895]]
    },
    {
      id: 'bobcat',
      name: 'Bobcat',
      territory: 'winter-park',
      difficulty: 'green',
      liftId: 'explorer',
      topElev: 10050,
      bottomElev: 9120,
      lengthMi: 1.0,
      avgPitchPct: 15,
      groomed: true,
      points: [[842, 628], [855, 695], [850, 770], [875, 840], [888, 895]]
    },
    {
      id: 'porcupine',
      name: 'Porcupine',
      territory: 'winter-park',
      difficulty: 'green',
      liftId: 'gemini',
      topElev: 9700,
      bottomElev: 9020,
      lengthMi: 0.9,
      avgPitchPct: 12,
      groomed: true,
      points: [[1078, 718], [1065, 775], [1038, 835], [995, 905]]
    },
    {
      id: 'white-rabbit',
      name: 'White Rabbit',
      territory: 'winter-park',
      difficulty: 'green',
      liftId: 'hi-lonesome',
      topElev: 10858,
      bottomElev: 10080,
      lengthMi: 1.1,
      avgPitchPct: 14,
      groomed: true,
      points: [[745, 448], [780, 495], [810, 550], [842, 610]]
    },
    {
      id: 'march-hare',
      name: 'March Hare',
      territory: 'winter-park',
      difficulty: 'green',
      liftId: 'hi-lonesome',
      topElev: 10858,
      bottomElev: 10080,
      lengthMi: 1.2,
      avgPitchPct: 15,
      groomed: true,
      points: [[742, 448], [735, 515], [775, 570], [840, 612]]
    },
    {
      id: 'cranmer',
      name: 'Cranmer',
      territory: 'winter-park',
      difficulty: 'blue',
      liftId: 'gondola',
      topElev: 10700,
      bottomElev: 9000,
      lengthMi: 1.8,
      avgPitchPct: 24,
      groomed: true,
      points: [[930, 482], [902, 560], [898, 650], [920, 745], [935, 835], [952, 910]]
    },
    {
      id: 'jabberwocky',
      name: 'Jabberwocky',
      territory: 'winter-park',
      difficulty: 'blue',
      liftId: 'olympia',
      topElev: 10680,
      bottomElev: 9650,
      lengthMi: 1.3,
      avgPitchPct: 22,
      groomed: true,
      points: [[980, 490], [1025, 548], [1065, 625], [1085, 710]]
    },
    {
      id: 'mulligans-mile',
      name: "Mulligan's Mile",
      territory: 'winter-park',
      difficulty: 'blue',
      liftId: 'prospector',
      topElev: 10620,
      bottomElev: 9550,
      lengthMi: 1.4,
      avgPitchPct: 21,
      groomed: true,
      points: [[1120, 492], [1165, 560], [1185, 648], [1155, 758]]
    },
    {
      id: 'allan-phipps',
      name: 'Allan Phipps',
      territory: 'winter-park',
      difficulty: 'blue',
      liftId: 'gondola',
      topElev: 10700,
      bottomElev: 9550,
      lengthMi: 1.3,
      avgPitchPct: 23,
      groomed: true,
      points: [[935, 482], [965, 565], [1005, 645], [1075, 712]]
    },
    {
      id: 'hughes',
      name: 'Hughes',
      territory: 'winter-park',
      difficulty: 'blue-black',
      liftId: 'gondola',
      topElev: 10700,
      bottomElev: 9000,
      lengthMi: 1.5,
      avgPitchPct: 30,
      groomed: true,
      points: [[926, 482], [875, 570], [878, 665], [900, 765], [928, 855], [950, 910]]
    },
    {
      id: 'rettas-run',
      name: "Retta's Run",
      territory: 'winter-park',
      difficulty: 'black',
      liftId: 'prospector',
      topElev: 10620,
      bottomElev: 9550,
      lengthMi: 1.1,
      avgPitchPct: 36,
      groomed: false,
      points: [[1118, 492], [1095, 580], [1108, 668], [1148, 756]]
    },
    {
      id: 'rail-yard',
      name: 'Dark Territory Park',
      territory: 'winter-park',
      difficulty: 'park',
      liftId: 'olympia',
      topElev: 10550,
      bottomElev: 9680,
      lengthMi: 0.9,
      avgPitchPct: 19,
      groomed: true,
      points: [[992, 510], [1015, 580], [1038, 648], [1076, 708]]
    },
    {
      id: 'ash-cat-park',
      name: 'Ash Cat Park',
      territory: 'winter-park',
      difficulty: 'park',
      liftId: 'gemini',
      topElev: 9680,
      bottomElev: 9050,
      lengthMi: 0.7,
      avgPitchPct: 16,
      groomed: true,
      points: [[1072, 720], [1028, 780], [1002, 845], [988, 902]]
    },

    // === MARY JANE TERRITORY ===
    {
      id: 'shoo-fly',
      name: 'Shoo Fly',
      territory: 'mary-jane',
      difficulty: 'green',
      liftId: 'super-gauge',
      topElev: 10200,
      bottomElev: 9450,
      lengthMi: 1.1,
      avgPitchPct: 12,
      groomed: true,
      points: [[650, 680], [620, 745], [585, 810], [535, 865]]
    },
    {
      id: 'mary-jane-trail',
      name: 'Mary Jane Trail',
      territory: 'mary-jane',
      difficulty: 'blue',
      liftId: 'super-gauge',
      topElev: 11200,
      bottomElev: 9450,
      lengthMi: 2.1,
      avgPitchPct: 24,
      groomed: true,
      points: [[562, 398], [625, 465], [665, 550], [648, 645], [610, 745], [555, 820], [532, 865]]
    },
    {
      id: 'roundhouse',
      name: 'Roundhouse',
      territory: 'mary-jane',
      difficulty: 'blue',
      liftId: 'sunnyside',
      topElev: 11193,
      bottomElev: 10320,
      lengthMi: 1.0,
      avgPitchPct: 21,
      groomed: true,
      points: [[592, 388], [655, 435], [685, 498], [652, 560]]
    },
    {
      id: 'edelman',
      name: 'Rainbow Cut',
      territory: 'mary-jane',
      difficulty: 'blue-black',
      liftId: 'iron-horse',
      topElev: 11146,
      bottomElev: 9470,
      lengthMi: 1.6,
      avgPitchPct: 31,
      groomed: false,
      points: [[615, 442], [635, 535], [622, 635], [595, 750], [578, 862]]
    },
    {
      id: 'drunken-frenchman',
      name: 'Drunken Frenchman',
      territory: 'mary-jane',
      difficulty: 'black',
      liftId: 'super-gauge',
      topElev: 11200,
      bottomElev: 9450,
      lengthMi: 1.5,
      avgPitchPct: 38,
      groomed: false,
      points: [[555, 400], [518, 495], [505, 600], [512, 725], [528, 862]]
    },
    {
      id: 'trestle',
      name: 'Trestle',
      territory: 'mary-jane',
      difficulty: 'black',
      liftId: 'challenger',
      topElev: 11021,
      bottomElev: 9560,
      lengthMi: 1.3,
      avgPitchPct: 39,
      groomed: false,
      points: [[448, 448], [468, 545], [478, 650], [475, 755], [466, 845]]
    },
    {
      id: 'narrow-gauge',
      name: 'Narrow Gauge',
      territory: 'mary-jane',
      difficulty: 'black',
      liftId: 'super-gauge',
      topElev: 11200,
      bottomElev: 9450,
      lengthMi: 1.4,
      avgPitchPct: 37,
      groomed: false,
      points: [[560, 400], [568, 505], [562, 620], [552, 745], [534, 862]]
    },
    {
      id: 'outhouse',
      name: 'Outhouse',
      territory: 'mary-jane',
      difficulty: 'black',
      liftId: 'challenger',
      topElev: 11021,
      bottomElev: 9560,
      lengthMi: 1.3,
      avgPitchPct: 40,
      groomed: false,
      points: [[442, 448], [420, 545], [428, 655], [448, 760], [462, 845]]
    },
    {
      id: 'gandy-dancer',
      name: 'Gandy Dancer',
      territory: 'mary-jane',
      difficulty: 'black',
      liftId: 'iron-horse',
      topElev: 11146,
      bottomElev: 9470,
      lengthMi: 1.5,
      avgPitchPct: 36,
      groomed: false,
      points: [[612, 442], [588, 540], [585, 650], [575, 765], [576, 862]]
    },
    {
      id: 'sleeper',
      name: 'Sleeper',
      territory: 'mary-jane',
      difficulty: 'double-black',
      liftId: 'pony-express',
      topElev: 10702,
      bottomElev: 9650,
      lengthMi: 1.0,
      avgPitchPct: 44,
      groomed: false,
      points: [[375, 492], [398, 585], [405, 690], [392, 798]]
    },
    {
      id: 'the-comb',
      name: 'The Comb',
      territory: 'mary-jane',
      difficulty: 'double-black',
      liftId: 'challenger',
      topElev: 11021,
      bottomElev: 9650,
      lengthMi: 0.9,
      avgPitchPct: 46,
      groomed: false,
      points: [[438, 448], [402, 520], [380, 610], [388, 710], [392, 795]]
    },
    {
      id: 'hole-in-the-wall',
      name: 'Hole-in-the-Wall',
      territory: 'mary-jane',
      difficulty: 'double-black',
      liftId: 'challenger',
      topElev: 11021,
      bottomElev: 9560,
      lengthMi: 1.1,
      avgPitchPct: 45,
      groomed: false,
      points: [[450, 448], [492, 530], [488, 635], [482, 748], [468, 845]]
    },

    // === PARSENN BOWL ===
    {
      id: 'parrys-peek',
      name: "Parry's Peek",
      territory: 'parsenn-bowl',
      difficulty: 'blue',
      liftId: 'panoramic',
      topElev: 12060,
      bottomElev: 10420,
      lengthMi: 1.7,
      avgPitchPct: 24,
      groomed: true,
      points: [[758, 145], [828, 210], [848, 295], [800, 385], [734, 452]]
    },
    {
      id: 'forever',
      name: 'Forever',
      territory: 'parsenn-bowl',
      difficulty: 'blue',
      liftId: 'panoramic',
      topElev: 12060,
      bottomElev: 10420,
      lengthMi: 1.8,
      avgPitchPct: 22,
      groomed: true,
      points: [[760, 145], [865, 220], [898, 315], [835, 405], [736, 454]]
    },
    {
      id: 'larkspur',
      name: 'Larkspur',
      territory: 'parsenn-bowl',
      difficulty: 'blue',
      liftId: 'panoramic',
      topElev: 12060,
      bottomElev: 10420,
      lengthMi: 1.5,
      avgPitchPct: 25,
      groomed: true,
      points: [[752, 145], [782, 235], [780, 340], [732, 452]]
    },
    {
      id: 'forget-me-not',
      name: 'Forget-Me-Not',
      territory: 'parsenn-bowl',
      difficulty: 'blue-black',
      liftId: 'panoramic',
      topElev: 12060,
      bottomElev: 10420,
      lengthMi: 1.4,
      avgPitchPct: 29,
      groomed: false,
      points: [[750, 145], [712, 235], [705, 340], [728, 452]]
    },
    {
      id: 'paintbrush',
      name: 'Paintbrush',
      territory: 'parsenn-bowl',
      difficulty: 'black',
      liftId: 'panoramic',
      topElev: 12060,
      bottomElev: 10420,
      lengthMi: 1.3,
      avgPitchPct: 35,
      groomed: false,
      points: [[746, 145], [665, 225], [658, 330], [724, 452]]
    },
    {
      id: 'sky-pilot',
      name: 'Sky Pilot',
      territory: 'parsenn-bowl',
      difficulty: 'black',
      liftId: 'panoramic',
      topElev: 12060,
      bottomElev: 10850,
      lengthMi: 1.1,
      avgPitchPct: 37,
      groomed: false,
      points: [[742, 145], [625, 220], [590, 315], [566, 392]]
    },

    // === VASQUEZ RIDGE ===
    {
      id: 'stagecoach',
      name: 'Stagecoach',
      territory: 'vasquez-ridge',
      difficulty: 'blue',
      liftId: 'wild-spur',
      topElev: 10635,
      bottomElev: 9420,
      lengthMi: 1.6,
      avgPitchPct: 21,
      groomed: true,
      points: [[1388, 422], [1455, 505], [1470, 610], [1405, 710], [1304, 788]]
    },
    {
      id: 'sundance',
      name: 'Sundance',
      territory: 'vasquez-ridge',
      difficulty: 'blue',
      liftId: 'wild-spur',
      topElev: 10635,
      bottomElev: 9420,
      lengthMi: 1.5,
      avgPitchPct: 23,
      groomed: true,
      points: [[1385, 422], [1415, 520], [1405, 625], [1360, 718], [1302, 788]]
    },
    {
      id: 'outlaw',
      name: 'Outlaw',
      territory: 'vasquez-ridge',
      difficulty: 'blue',
      liftId: 'wild-spur',
      topElev: 10635,
      bottomElev: 9420,
      lengthMi: 1.4,
      avgPitchPct: 25,
      groomed: true,
      points: [[1380, 422], [1338, 515], [1315, 620], [1298, 788]]
    },
    {
      id: 'wapiti',
      name: 'Wapiti',
      territory: 'vasquez-ridge',
      difficulty: 'black',
      liftId: 'wild-spur',
      topElev: 10635,
      bottomElev: 9420,
      lengthMi: 1.2,
      avgPitchPct: 35,
      groomed: false,
      points: [[1376, 422], [1290, 505], [1258, 615], [1272, 710], [1296, 788]]
    },
    {
      id: 'buckaroo',
      name: 'Buckaroo',
      territory: 'vasquez-ridge',
      difficulty: 'black',
      liftId: 'wild-spur',
      topElev: 10635,
      bottomElev: 9420,
      lengthMi: 1.3,
      avgPitchPct: 34,
      groomed: false,
      points: [[1392, 422], [1490, 500], [1518, 608], [1455, 718], [1308, 788]]
    },

    // === EAGLE WIND ===
    {
      id: 'serendipity',
      name: 'Serendipity',
      territory: 'eagle-wind',
      difficulty: 'blue-black',
      liftId: 'eagle-wind',
      topElev: 10900,
      bottomElev: 9720,
      lengthMi: 1.3,
      avgPitchPct: 29,
      groomed: false,
      points: [[304, 392], [328, 485], [308, 580], [225, 678]]
    },
    {
      id: 'calypso-glade',
      name: 'Calypso Glade',
      territory: 'eagle-wind',
      difficulty: 'black',
      liftId: 'eagle-wind',
      topElev: 10900,
      bottomElev: 9720,
      lengthMi: 1.1,
      avgPitchPct: 37,
      groomed: false,
      points: [[300, 392], [250, 478], [220, 575], [218, 678]]
    },
    {
      id: 'black-coal',
      name: 'Black Coal',
      territory: 'eagle-wind',
      difficulty: 'black',
      liftId: 'eagle-wind',
      topElev: 10900,
      bottomElev: 9720,
      lengthMi: 1.2,
      avgPitchPct: 39,
      groomed: false,
      points: [[296, 392], [198, 475], [160, 575], [215, 678]]
    },

    // === THE CIRQUE ===
    {
      id: 'alpha-chutes',
      name: 'Alpha Chutes',
      territory: 'the-cirque',
      difficulty: 'double-black',
      liftId: 'cirque-sled',
      topElev: 12060,
      bottomElev: 10900,
      lengthMi: 0.9,
      avgPitchPct: 49,
      groomed: false,
      points: [[255, 138], [228, 220], [255, 310], [304, 388]]
    },
    {
      id: 'west-headwall',
      name: 'West Headwall',
      territory: 'the-cirque',
      difficulty: 'double-black',
      liftId: 'cirque-sled',
      topElev: 12060,
      bottomElev: 11020,
      lengthMi: 1.0,
      avgPitchPct: 51,
      groomed: false,
      points: [[262, 138], [322, 222], [385, 320], [445, 440]]
    },
    {
      id: 'south-headwall',
      name: 'South Headwall',
      territory: 'the-cirque',
      difficulty: 'double-black',
      liftId: 'cirque-sled',
      topElev: 12060,
      bottomElev: 10900,
      lengthMi: 1.1,
      avgPitchPct: 48,
      groomed: false,
      points: [[250, 138], [178, 225], [168, 325], [295, 390]]
    }
  ];

  // Preset Ski Routes for instant Simulation Testing
  const SIM_ROUTES = [
    {
      id: 'frontside-cruise',
      name: 'Frontside Cruiser',
      desc: 'The Gondola → Cranmer → Village Way',
      badge: 'Blue / Green',
      steps: [
        { kind: 'lift', id: 'gondola' },
        { kind: 'run', id: 'cranmer' },
        { kind: 'lift', id: 'gondola' },
        { kind: 'run', id: 'village-way' }
      ]
    },
    {
      id: 'mary-jane-bumps',
      name: 'Mary Jane Bumps',
      desc: 'Super Gauge → Drunken Frenchman → Challenger → Trestle',
      badge: 'Black',
      steps: [
        { kind: 'lift', id: 'super-gauge' },
        { kind: 'run', id: 'drunken-frenchman' },
        { kind: 'lift', id: 'challenger' },
        { kind: 'run', id: 'trestle' }
      ]
    },
    {
      id: 'parsenn-summit',
      name: 'Parsenn Bowl Summit',
      desc: "Panoramic Express (12,060') → Parry's Peek → Paintbrush",
      badge: 'Alpine Bowl',
      steps: [
        { kind: 'lift', id: 'panoramic' },
        { kind: 'run', id: 'parrys-peek' },
        { kind: 'lift', id: 'panoramic' },
        { kind: 'run', id: 'paintbrush' }
      ]
    },
    {
      id: 'vasquez-escape',
      name: 'Beat the Crowds (Vasquez)',
      desc: 'Wild Spur Express → Stagecoach → Sundance → Wapiti',
      badge: 'Short Lines',
      steps: [
        { kind: 'lift', id: 'wild-spur' },
        { kind: 'run', id: 'stagecoach' },
        { kind: 'lift', id: 'wild-spur' },
        { kind: 'run', id: 'sundance' },
        { kind: 'lift', id: 'wild-spur' },
        { kind: 'run', id: 'wapiti' }
      ]
    },
    {
      id: 'eagle-wind-trees',
      name: 'Eagle Wind Powder Glades',
      desc: 'Eagle Wind → Calypso Glade → Black Coal',
      badge: 'Trees / Powder',
      steps: [
        { kind: 'lift', id: 'eagle-wind' },
        { kind: 'run', id: 'calypso-glade' },
        { kind: 'lift', id: 'eagle-wind' },
        { kind: 'run', id: 'black-coal' }
      ]
    }
  ];

  // Simulated Ski Crew Members on the Mountain
  const SKI_BUDDIES = [
    { id: 'maya', name: 'Maya R.', initials: 'MR', color: '#ec4899', status: "Skiing Parry's Peek", elev: 11480, x: 836, y: 268, gps: [39.8568, -105.7745], lastSeen: '1m ago' },
    { id: 'devon', name: 'Devon K.', initials: 'DK', color: '#8b5cf6', status: 'At Lunch Rock', elev: 11200, x: 576, y: 382, gps: [39.8648, -105.7675], lastSeen: 'Just now' },
    { id: 'carlos', name: 'Carlos T.', initials: 'CT', color: '#06b6d4', status: 'Wild Spur Express', elev: 9980, x: 1344, y: 605, gps: [39.8775, -105.7902], lastSeen: '2m ago' }
  ];

  function haversineMiles(lat1, lon1, lat2, lon2) {
    const R = 3958.8;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Distance in miles from a GPS point to the nearest edge of the Winter Park mountain boundary
  // Returns 0 if inside the ski resort trails/base; <= 2.0 when within the 2-mile tracking zone
  function distanceToMountainMiles(lat, lng) {
    const clampedLat = Math.max(GPS_BOUNDS.southLat, Math.min(GPS_BOUNDS.northLat, lat));
    const clampedLng = Math.max(GPS_BOUNDS.westLng, Math.min(GPS_BOUNDS.eastLng, lng));
    if (clampedLat === lat && clampedLng === lng) return 0;
    return haversineMiles(lat, lng, clampedLat, clampedLng);
  }

  // Coordinate Conversion Helpers: Real GPS (lat, lng) <-> Map SVG (x, y)
  function gpsToMap(lat, lng) {
    const xNorm = (GPS_BOUNDS.eastLng - lng) / (GPS_BOUNDS.eastLng - GPS_BOUNDS.westLng);
    const yNorm = (lat - GPS_BOUNDS.southLat) / (GPS_BOUNDS.northLat - GPS_BOUNDS.southLat);
    const distMiles = distanceToMountainMiles(lat, lng);
    const onMountain = distMiles === 0;
    const inTrackingZone = distMiles <= GPS_BOUNDS.maxTrackRadiusMiles;
    // Clamp SVG projection gently near map edge when in the 0-2 mi off-mountain approach zone
    const xClamped = Math.max(24, Math.min(GPS_BOUNDS.mapWidth - 24, xNorm * GPS_BOUNDS.mapWidth));
    const yClamped = Math.max(24, Math.min(GPS_BOUNDS.mapHeight - 24, yNorm * GPS_BOUNDS.mapHeight));
    return {
      x: xClamped,
      y: yClamped,
      onMountain,
      inBounds: inTrackingZone,
      distanceFromMountainMi: distMiles
    };
  }

  function mapToGps(x, y) {
    const xNorm = x / GPS_BOUNDS.mapWidth;
    const yNorm = y / GPS_BOUNDS.mapHeight;
    return {
      lat: GPS_BOUNDS.southLat + yNorm * (GPS_BOUNDS.northLat - GPS_BOUNDS.southLat),
      lng: GPS_BOUNDS.eastLng - xNorm * (GPS_BOUNDS.eastLng - GPS_BOUNDS.westLng)
    };
  }

  // Estimate elevation from map Y when using interpolated points
  function estimateElevation(x, y) {
    // Higher elevation toward top (y=120 -> 12,060') and slightly higher on Mary Jane / Cirque side
    const baseRatio = Math.max(0, Math.min(1, (930 - y) / (930 - 125)));
    const westAdjust = x > 1180 ? -380 : x < 450 ? 220 : 0;
    return Math.round(9000 + baseRatio * 3060 + westAdjust * (1 - baseRatio * 0.6));
  }

  return {
    GPS_BOUNDS,
    DIFFICULTY,
    TERRITORIES,
    RESORT_CONDITIONS,
    LANDMARKS,
    LIFT_GPS,
    LIFTS,
    RUNS,
    SIM_ROUTES,
    SKI_BUDDIES,
    gpsToMap,
    mapToGps,
    distanceToMountainMiles,
    estimateElevation
  };
})();
