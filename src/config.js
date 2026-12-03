/**
 * Core configuration, palette, vehicle archetypes, and achievement definitions
 * for Night Lane — 4-Lane Highway Dodger.
 */

export const WORLD = {
  WIDTH: 520,
  HEIGHT: 760,
  VERGE_WIDTH: 76,
  ROAD_LEFT: 76,
  ROAD_RIGHT: 444,
  ROAD_WIDTH: 368,
  LANE_COUNT: 4,
  LANE_WIDTH: 92, // 368 / 4
  LANE_CENTERS: [122, 214, 306, 398],
};

export const PLAYER_CONFIG = {
  START_LANE: 1, // 0-indexed -> Lane 2 (middle)
  BASE_Y: 604,
  MIN_Y: 548,
  MAX_Y: 646,
  WIDTH: 46,
  HEIGHT: 92,
  HITBOX_SCALE_X: 0.74, // ~26% forgiving horizontal margin
  HITBOX_SCALE_Y: 0.78, // ~22% forgiving vertical margin
  LANE_SWITCH_DURATION: 0.145, // seconds for crisp smooth lane glide
  COLOR_PRIMARY: '#FF1E56',
  COLOR_ACCENT: '#FF506B',
  COLOR_DARK: '#6B001B',
  COLOR_TRIM: '#FFDADB',
};

export const SPEED_CONFIG = {
  MIN_AUTO_SPEED: 300, // logical px/s (~55 MPH)
  MAX_AUTO_SPEED: 670, // logical px/s (~122 MPH)
  MIN_MANUAL_FLOOR: 235, // prevents braking exploits
  MAX_TOTAL_SPEED: 780, // top boost cap (~142 MPH)
  BOOST_BONUS: 120,
  BRAKE_PENALTY: 95,
  SCORE_RAMP_SCALE: 3600, // smooth exponential progression constant
  MPH_FACTOR: 0.182, // maps logical px/s -> arcade MPH readout
};

export const TRAFFIC_CONFIG = {
  SPAWN_Y: -130,
  MIN_WAVE_GAP_START: 1.55, // seconds between waves at start
  MIN_WAVE_GAP_END: 0.66, // seconds at peak difficulty
  MAX_WAVE_GAP_START: 2.05,
  MAX_WAVE_GAP_END: 0.92,
  MIN_SPEED_VARIATION: 0.88,
  MAX_SPEED_VARIATION: 1.14,
  TRAFFIC_WORLD_RATIO: 0.96, // oncoming visual travel speed relative to road speed
  MIN_SAME_LANE_HEADWAY: 215, // prevents same-lane pileups on spawn
  SAFE_REACTION_BUFFER: 0.17, // reaction + safety margin for reachable safe lane
  CLOSE_CALL_BONUS: 75,
  CLOSE_CALL_MARGIN_X: 72,
  CLOSE_CALL_PASS_WINDOW_Y: 36,
};

/**
 * Distinct non-red colors for oncoming traffic so the player's red sports car
 * always stands out at a glance.
 */
export const TRAFFIC_COLORS = [
  { id: 'teal', body: '#00E5FF', dark: '#005A66', glow: 'rgba(0, 229, 255, 0.45)', beam: 'rgba(0, 229, 255, 0.22)' },
  { id: 'yellow', body: '#FFD000', dark: '#6E5500', glow: 'rgba(255, 208, 0, 0.45)', beam: 'rgba(255, 224, 102, 0.22)' },
  { id: 'orange', body: '#FF7A00', dark: '#6E3200', glow: 'rgba(255, 122, 0, 0.45)', beam: 'rgba(255, 160, 64, 0.22)' },
  { id: 'violet', body: '#B537F2', dark: '#4C106B', glow: 'rgba(181, 55, 242, 0.45)', beam: 'rgba(199, 118, 255, 0.22)' },
  { id: 'mint', body: '#19F5A7', dark: '#06593C', glow: 'rgba(25, 245, 167, 0.42)', beam: 'rgba(120, 255, 210, 0.20)' },
  { id: 'ice', body: '#7DA8FF', dark: '#21386E', glow: 'rgba(125, 168, 255, 0.42)', beam: 'rgba(176, 206, 255, 0.22)' },
  { id: 'silver', body: '#C6D4EA', dark: '#465266', glow: 'rgba(198, 212, 234, 0.38)', beam: 'rgba(224, 236, 255, 0.22)' },
];

/**
 * 7 distinct oncoming vehicle designs (sedans, SUVs, sports cars, vans, etc.)
 */
export const VEHICLE_DESIGNS = [
  { id: 'sedan', label: 'SEDAN', width: 46, height: 90, hitboxX: 0.78, hitboxY: 0.82, speedBias: 1.0 },
  { id: 'coupe', label: 'COUPE', width: 44, height: 86, hitboxX: 0.76, hitboxY: 0.80, speedBias: 1.06 },
  { id: 'suv', label: 'SUV', width: 52, height: 102, hitboxX: 0.80, hitboxY: 0.84, speedBias: 0.94 },
  { id: 'van', label: 'VAN', width: 54, height: 114, hitboxX: 0.80, hitboxY: 0.85, speedBias: 0.89 },
  { id: 'hatchback', label: 'COMPACT', width: 44, height: 78, hitboxX: 0.76, hitboxY: 0.80, speedBias: 1.02 },
  { id: 'pickup', label: 'PICKUP', width: 50, height: 104, hitboxX: 0.78, hitboxY: 0.83, speedBias: 0.95 },
  { id: 'supercar', label: 'GT', width: 46, height: 90, hitboxX: 0.76, hitboxY: 0.80, speedBias: 1.1 },
];

export const ACHIEVEMENTS = [
  {
    id: 'firstDrive',
    title: 'First Drive',
    description: 'Complete your first highway run.',
    icon: 'sports_motorsports',
    targetText: '1 Run',
  },
  {
    id: 'roadRunner',
    title: 'Road Runner',
    description: 'Reach 1,000 points in a single run.',
    icon: 'speed',
    targetText: '1,000 PTS',
  },
  {
    id: 'untouchable',
    title: 'Untouchable',
    description: 'Reach 2,500 points cleanly without crashing.',
    icon: 'verified_user',
    targetText: '2,500 PTS',
  },
  {
    id: 'speedDemon',
    title: 'Speed Demon',
    description: 'Reach 5,000 points in a single run.',
    icon: 'bolt',
    targetText: '5,000 PTS',
  },
  {
    id: 'closeShaver',
    title: 'Close Shaver',
    description: 'Complete 10 total close calls.',
    icon: 'flash_on',
    targetText: '10 Close Calls',
  },
  {
    id: 'survivor',
    title: 'Survivor',
    description: 'Survive for 2 minutes in a single run.',
    icon: 'timer',
    targetText: '02:00',
  },
];

export const STORAGE_KEY = 'fourLane.save.v1';
