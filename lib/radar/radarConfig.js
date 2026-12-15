// Purday Radar — alert engine config (see lib/radar/useRadarAlerts.js).

// Venue proximity radius, in meters, fed to evaluate_radar_proximity via radar-scan.
export const RADAR_RADIUS_M = 500;

// Minimum gap between proximity checks, so a walking user pings at a sane rate.
export const RADAR_PING_INTERVAL_MS = 15000;
