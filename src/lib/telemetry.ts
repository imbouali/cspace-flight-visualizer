/**
 * C’Space flight telemetry types and a deterministic, synthetic demo source.
 *
 * Hardware is still to be confirmed: ESP32 is tentative, the pressure sensor
 * may be an MS5607 or BMP390, and no SA828 serial link/protocol is specified.
 * The ranges below are sensor measurement ranges, not electrical/absolute
 * maximum ratings; confirm the exact part, configuration and board before use.
 */

export type TimestampUnixMs = number;
export type PressurePa = number;
export type AltitudeM = number;

/** A 3D vector whose component unit is defined by the containing field. */
export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

/** Acceleration measured in the sensor/body frame, in metres per second². */
export type AccelerationMps2 = Vector3;

/** Angular velocity in the sensor/body frame, in radians per second. */
export type AngularVelocityRadPerSec = Vector3;

/**
 * Unit quaternion rotating body-frame vectors into the local ENU frame.
 * The demo uses a small deterministic rotation about the body Y axis; a
 * production decoder must define its quaternion ordering, handedness and
 * frame convention.
 */
export interface OrientationQuaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** Local East-North-Up position in metres, relative to an arbitrary origin. */
export type LocalPositionEstimateM = Vector3;

/**
 * One telemetry observation. The position is local and is not an absolute
 * 3D fix. Inertial-only position integration drifts and needs external
 * references/corrections (for example GNSS or surveyed launch coordinates).
 */
export interface TelemetrySample {
  timestampUnixMs: TimestampUnixMs;
  accelerationMps2: AccelerationMps2;
  angularVelocityRadPerSec: AngularVelocityRadPerSec;
  pressurePa: PressurePa;
  barometricAltitudeM: AltitudeM;
  orientation: OrientationQuaternion;
  localPositionEstimateM: LocalPositionEstimateM;
  positionEstimateKind: "simulated-reference-plus-drift";
}

export type PressureSensorModel = "MS5607" | "BMP390";

/**
 * Nominal configured full-scale ranges from the listed part nomenclature:
 * LSM6DSO32 accelerometer ±32 g and gyroscope ±2000 dps.
 * Pressure limits are in pascals: MS5607 10–1200 mbar; BMP390 300–1250 hPa.
 * Check the exact sensor variant and selected configuration against its
 * datasheet before treating these as acceptance limits for flight hardware.
 */
export const SENSOR_MEASUREMENT_LIMITS = {
  LSM6DSO32: {
    accelerationMps2: {
      min: -32 * 9.80665,
      max: 32 * 9.80665,
    },
    angularVelocityRadPerSec: {
      min: (-2000 * Math.PI) / 180,
      max: (2000 * Math.PI) / 180,
    },
  },
  pressurePa: {
    MS5607: { min: 1_000, max: 120_000 },
    BMP390: { min: 30_000, max: 125_000 },
  },
} as const;

export interface TelemetrySimulatorOptions {
  /** Fixed epoch for reproducible demos; defaults to a fixed reference date. */
  startTimestampUnixMs?: TimestampUnixMs;
  /** Sample interval in seconds. Defaults to 20 ms (50 Hz). */
  stepSeconds?: number;
  /** Launch-site pressure in pascals; defaults to standard atmosphere. */
  launchPressurePa?: PressurePa;
}

export interface TelemetrySimulator {
  /** Return the next sample and advance the deterministic flight simulation. */
  next(): TelemetrySample;
  /** Return the simulator to its initial state. */
  reset(): void;
}

const STANDARD_GRAVITY_MPS2 = 9.80665;
const DEFAULT_START_TIMESTAMP_UNIX_MS = Date.UTC(2025, 0, 1, 12, 0, 0);
const DEFAULT_STEP_SECONDS = 0.02;
const DEFAULT_LAUNCH_PRESSURE_PA = 101_325;
const ATTITUDE_PITCH_AMPLITUDE_RAD = 0.12;
const ATTITUDE_PITCH_ANGULAR_FREQUENCY_RAD_PER_SEC = 0.45;
const BAROMETRIC_SCALE_HEIGHT_M = 44_330;
const BAROMETRIC_EXPONENT = 5.255;

export const STABTRAJ_REFERENCE = {
  source: "ESA_stabtraj_v0.4_RCE1.xlsx · Trajecto",
  motor: "Pandora / Pro24-6G-BS 143G150",
  rocketMassKg: 1.4599,
  launchRailLengthM: 2.5,
  launchElevationDeg: 80,
  windSpeedMps: 5,
  railExitSeconds: 0.19,
  motorBurnoutSeconds: 1.11,
  satelliteSeparationSeconds: 3.5,
  apogeeSeconds: 7.96,
  apogeeAltitudeM: 319.6,
  apogeeDownrangeM: 107.2,
  parachuteDescentSpeedMps: 7.6168,
  descentDurationSeconds: 41.965,
  flightDurationSeconds: 49.925,
  crosswindDriftM: 209.8,
} as const;

interface TrajectoryCheckpoint {
  timeSeconds: number;
  altitudeM: number;
  altitudeVelocityMps: number;
  downrangeM: number;
  downrangeVelocityMps: number;
}

interface InterpolatedKinematics {
  positionM: number;
  velocityMps: number;
  accelerationMps2: number;
}

interface ReferenceTrajectoryState {
  altitudeM: number;
  verticalVelocityMps: number;
  verticalAccelerationMps2: number;
  downrangeM: number;
  crosswindDriftM: number;
}

// Rounded event values from the supplied StabTraj workbook; only checkpoints
// are reused, with independent cubic interpolation between them.
const TRAJECTORY_CHECKPOINTS: readonly TrajectoryCheckpoint[] = [
  { timeSeconds: 0, altitudeM: 0, altitudeVelocityMps: 0, downrangeM: 0, downrangeVelocityMps: 0 },
  { timeSeconds: 0.19, altitudeM: 2.326, altitudeVelocityMps: 24.483, downrangeM: 0.41, downrangeVelocityMps: 4.317 },
  { timeSeconds: 1.11, altitudeM: 64, altitudeVelocityMps: 82.8, downrangeM: 12.404, downrangeVelocityMps: 16.95 },
  { timeSeconds: 3.5, altitudeM: 217.508, altitudeVelocityMps: 47.7, downrangeM: 49.138, downrangeVelocityMps: 14.16 },
  { timeSeconds: 7.96, altitudeM: 319.637, altitudeVelocityMps: 0, downrangeM: 107.186, downrangeVelocityMps: 12.348 },
];

function pressureAtAltitude(
  altitudeM: number,
  launchPressurePa: PressurePa,
): PressurePa {
  const atmosphereRatio = Math.max(0.01, 1 - altitudeM / BAROMETRIC_SCALE_HEIGHT_M);
  return launchPressurePa * Math.pow(atmosphereRatio, BAROMETRIC_EXPONENT);
}

function altitudeFromPressure(
  pressurePa: PressurePa,
  launchPressurePa: PressurePa,
): AltitudeM {
  return (
    BAROMETRIC_SCALE_HEIGHT_M *
    (1 - Math.pow(pressurePa / launchPressurePa, 1 / BAROMETRIC_EXPONENT))
  );
}

function interpolateKinematics(
  timeSeconds: number,
  left: TrajectoryCheckpoint,
  right: TrajectoryCheckpoint,
  positionKey: "altitudeM" | "downrangeM",
  velocityKey: "altitudeVelocityMps" | "downrangeVelocityMps",
): InterpolatedKinematics {
  const duration = right.timeSeconds - left.timeSeconds;
  const t = Math.max(0, Math.min(1, (timeSeconds - left.timeSeconds) / duration));
  const t2 = t * t;
  const t3 = t2 * t;
  const start = left[positionKey];
  const end = right[positionKey];
  const startVelocity = left[velocityKey];
  const endVelocity = right[velocityKey];

  const position =
    (2 * t3 - 3 * t2 + 1) * start +
    (t3 - 2 * t2 + t) * duration * startVelocity +
    (-2 * t3 + 3 * t2) * end +
    (t3 - t2) * duration * endVelocity;
  const velocity =
    ((6 * t2 - 6 * t) / duration) * start +
    (3 * t2 - 4 * t + 1) * startVelocity +
    ((-6 * t2 + 6 * t) / duration) * end +
    (3 * t2 - 2 * t) * endVelocity;
  const acceleration =
    ((12 * t - 6) / (duration * duration)) * start +
    ((6 * t - 4) / duration) * startVelocity +
    ((-12 * t + 6) / (duration * duration)) * end +
    ((6 * t - 2) / duration) * endVelocity;

  return { positionM: position, velocityMps: velocity, accelerationMps2: acceleration };
}

function referenceTrajectoryAt(timeSeconds: number): ReferenceTrajectoryState {
  const apogeeSeconds = STABTRAJ_REFERENCE.apogeeSeconds;
  const apogee = TRAJECTORY_CHECKPOINTS[TRAJECTORY_CHECKPOINTS.length - 1];

  if (timeSeconds >= apogeeSeconds) {
    const descentSeconds = Math.min(
      timeSeconds - apogeeSeconds,
      STABTRAJ_REFERENCE.descentDurationSeconds,
    );
    const altitudeM = Math.max(
      0,
      STABTRAJ_REFERENCE.apogeeAltitudeM -
        STABTRAJ_REFERENCE.parachuteDescentSpeedMps * descentSeconds,
    );
    const landed = timeSeconds >= STABTRAJ_REFERENCE.flightDurationSeconds;
    return {
      altitudeM: landed ? 0 : altitudeM,
      verticalVelocityMps: landed ? 0 : -STABTRAJ_REFERENCE.parachuteDescentSpeedMps,
      verticalAccelerationMps2: 0,
      downrangeM: apogee.downrangeM,
      crosswindDriftM: Math.min(
        STABTRAJ_REFERENCE.windSpeedMps * descentSeconds,
        STABTRAJ_REFERENCE.crosswindDriftM,
      ),
    };
  }

  let rightIndex = 1;
  while (
    rightIndex < TRAJECTORY_CHECKPOINTS.length - 1 &&
    timeSeconds > TRAJECTORY_CHECKPOINTS[rightIndex].timeSeconds
  ) {
    rightIndex += 1;
  }
  const left = TRAJECTORY_CHECKPOINTS[rightIndex - 1];
  const right = TRAJECTORY_CHECKPOINTS[rightIndex];
  const altitude = interpolateKinematics(
    timeSeconds,
    left,
    right,
    "altitudeM",
    "altitudeVelocityMps",
  );
  const downrange = interpolateKinematics(
    timeSeconds,
    left,
    right,
    "downrangeM",
    "downrangeVelocityMps",
  );

  return {
    altitudeM: altitude.positionM,
    verticalVelocityMps: altitude.velocityMps,
    verticalAccelerationMps2: altitude.accelerationMps2,
    downrangeM: downrange.positionM,
    crosswindDriftM: 0,
  };
}

function simulatedPitchAngleRad(elapsedSeconds: number): number {
  return (
    ATTITUDE_PITCH_AMPLITUDE_RAD *
    Math.sin(
      ATTITUDE_PITCH_ANGULAR_FREQUENCY_RAD_PER_SEC *
        Math.min(elapsedSeconds, STABTRAJ_REFERENCE.flightDurationSeconds),
    )
  );
}

function simulatedPitchRateRadPerSec(elapsedSeconds: number): number {
  if (elapsedSeconds >= STABTRAJ_REFERENCE.flightDurationSeconds) return 0;
  return (
    ATTITUDE_PITCH_AMPLITUDE_RAD *
    ATTITUDE_PITCH_ANGULAR_FREQUENCY_RAD_PER_SEC *
    Math.cos(ATTITUDE_PITCH_ANGULAR_FREQUENCY_RAD_PER_SEC * elapsedSeconds)
  );
}

function simulatedOrientation(elapsedSeconds: number): OrientationQuaternion {
  const halfPitchRad = simulatedPitchAngleRad(elapsedSeconds) / 2;
  const quaternion = {
    x: 0,
    y: Math.sin(halfPitchRad),
    z: 0,
    w: Math.cos(halfPitchRad),
  };
  const norm = Math.hypot(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  return {
    x: quaternion.x / norm,
    y: quaternion.y / norm,
    z: quaternion.z / norm,
    w: quaternion.w / norm,
  };
}

/**
 * Create a repeatable flight profile interpolated from rounded StabTraj event
 * checkpoints. This is a visualization reference, not a flight dynamics model
 * or live hardware data. StabTraj does not provide onboard IMU orientation.
 *
 * A small integrated accelerometer bias is added to the reference position to
 * illustrate inertial drift; it is not an absolute position solution.
 */
export function createTelemetrySimulator(
  options: TelemetrySimulatorOptions = {},
): TelemetrySimulator {
  const startTimestampUnixMs =
    options.startTimestampUnixMs ?? DEFAULT_START_TIMESTAMP_UNIX_MS;
  const stepSeconds = options.stepSeconds ?? DEFAULT_STEP_SECONDS;
  const launchPressurePa = options.launchPressurePa ?? DEFAULT_LAUNCH_PRESSURE_PA;

  if (!Number.isFinite(stepSeconds) || stepSeconds <= 0 || stepSeconds > 1) {
    throw new RangeError("stepSeconds must be greater than 0 and no more than 1 second.");
  }
  if (!Number.isFinite(startTimestampUnixMs)) {
    throw new RangeError("startTimestampUnixMs must be a finite number.");
  }
  if (!Number.isFinite(launchPressurePa) || launchPressurePa <= 0) {
    throw new RangeError("launchPressurePa must be a positive finite number.");
  }

  let elapsedSeconds = 0;
  let estimatedEastVelocityMps = 0;
  let estimatedNorthVelocityMps = 0;
  let estimatedVerticalVelocityMps = 0;
  let eastPositionM = 0;
  let northPositionM = 0;
  let estimatedVerticalPositionM = 0;

  function reset(): void {
    elapsedSeconds = 0;
    estimatedEastVelocityMps = 0;
    estimatedNorthVelocityMps = 0;
    estimatedVerticalVelocityMps = 0;
    eastPositionM = 0;
    northPositionM = 0;
    estimatedVerticalPositionM = 0;
  }

  function next(): TelemetrySample {
    const referenceState = referenceTrajectoryAt(elapsedSeconds);
    const orientation = simulatedOrientation(elapsedSeconds);
    const pitchRad = simulatedPitchAngleRad(elapsedSeconds);
    const specificForceMps2 =
      referenceState.verticalAccelerationMps2 + STANDARD_GRAVITY_MPS2;
    const pressurePa = pressureAtAltitude(referenceState.altitudeM, launchPressurePa);
    const barometricAltitudeM = altitudeFromPressure(pressurePa, launchPressurePa);

    const sample: TelemetrySample = {
      timestampUnixMs: startTimestampUnixMs + elapsedSeconds * 1_000,
      // Specific force is rotated from local ENU into the simulated body frame.
      accelerationMps2: {
        x: -Math.sin(pitchRad) * specificForceMps2,
        y: 0,
        z: Math.cos(pitchRad) * specificForceMps2,
      },
      angularVelocityRadPerSec: {
        x: 0,
        y: simulatedPitchRateRadPerSec(elapsedSeconds),
        z: 0,
      },
      pressurePa,
      barometricAltitudeM,
      orientation,
      localPositionEstimateM: {
        x: referenceState.downrangeM + eastPositionM,
        y: referenceState.crosswindDriftM + northPositionM,
        z: referenceState.altitudeM + estimatedVerticalPositionM,
      },
      positionEstimateKind: "simulated-reference-plus-drift",
    };

    // Integrate fixed sensor biases on top of the reference trajectory.
    const eastAccelerationBiasMps2 = 0.012;
    const northAccelerationBiasMps2 = -0.009;
    const verticalAccelerationBiasMps2 = 0.02;
    estimatedEastVelocityMps += eastAccelerationBiasMps2 * stepSeconds;
    estimatedNorthVelocityMps += northAccelerationBiasMps2 * stepSeconds;
    estimatedVerticalVelocityMps += verticalAccelerationBiasMps2 * stepSeconds;
    eastPositionM += estimatedEastVelocityMps * stepSeconds;
    northPositionM += estimatedNorthVelocityMps * stepSeconds;
    estimatedVerticalPositionM += estimatedVerticalVelocityMps * stepSeconds;

    elapsedSeconds += stepSeconds;
    return sample;
  }

  return { next, reset };
}

/**
 * Reproducible sample lookup for a flight time in seconds, quantized down to
 * the latest tick on the default 50 Hz simulation grid.
 */
export function simulateTelemetrySample(
  elapsedSeconds: number,
  options: Omit<TelemetrySimulatorOptions, "stepSeconds"> = {},
): TelemetrySample {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) {
    throw new RangeError("elapsedSeconds must be a non-negative finite number.");
  }

  const simulator = createTelemetrySimulator(options);
  const sampleCount = Math.floor(elapsedSeconds / DEFAULT_STEP_SECONDS);
  let sample = simulator.next();
  for (let index = 0; index < sampleCount; index += 1) {
    sample = simulator.next();
  }
  return sample;
}
