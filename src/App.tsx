import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  Compass,
  Database,
  FastForward,
  Gauge,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Upload,
  Waves,
} from 'lucide-react'
import {
  createTelemetrySimulator,
  STABTRAJ_REFERENCE,
  type TelemetrySample,
  type TelemetrySimulator,
} from './lib/telemetry'
import './App.css'

const RocketViewer = lazy(() => import('./components/RocketViewer'))
const PARACHUTE_DEPLOYMENT_SECONDS = 1
const DEFAULT_CAD_MODEL_NAME = 'fusee.stp'

interface FlightSession {
  simulator: TelemetrySimulator
  samples: TelemetrySample[]
  startTimestampUnixMs: number
}

interface OrientationAngles {
  roll: number
  pitch: number
  yaw: number
}

function createFlightSession(): FlightSession {
  const simulator = createTelemetrySimulator({ stepSeconds: 0.1 })
  const firstSample = simulator.next()
  return {
    simulator,
    samples: [firstSample],
    startTimestampUnixMs: firstSample.timestampUnixMs,
  }
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI
}

function orientationAngles(sample: TelemetrySample): OrientationAngles {
  const { x, y, z, w } = sample.orientation
  const roll = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))
  const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x))))
  const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))

  return {
    roll: toDegrees(roll),
    pitch: toDegrees(pitch),
    yaw: toDegrees(yaw),
  }
}

function formatElapsed(seconds: number): string {
  return `T+${seconds.toFixed(1)} s`
}

function flightPhase(seconds: number): string {
  if (seconds < STABTRAJ_REFERENCE.motorBurnoutSeconds) return 'Propulsion'
  if (seconds < STABTRAJ_REFERENCE.apogeeSeconds) return 'Vol balistique'
  if (seconds < STABTRAJ_REFERENCE.flightDurationSeconds) return 'Descente parachute'
  return 'Récupérée'
}

function App() {
  const [flight, setFlight] = useState(createFlightSession)
  const [isRunning, setIsRunning] = useState(true)
  const [playbackRate, setPlaybackRate] = useState<1 | 2 | 4>(4)
  const [cadFile, setCadFile] = useState<File | null>(null)
  const [cadError, setCadError] = useState('')

  useEffect(() => {
    if (!isRunning) return

    const timer = window.setInterval(() => {
      const newSamples: TelemetrySample[] = []
      for (let index = 0; index < playbackRate; index += 1) {
        const sample = flight.simulator.next()
        newSamples.push(sample)
        const sampleElapsedSeconds =
          (sample.timestampUnixMs - flight.startTimestampUnixMs) / 1_000
        if (sampleElapsedSeconds >= STABTRAJ_REFERENCE.flightDurationSeconds) {
          setIsRunning(false)
          break
        }
      }
      setFlight((current) => ({
        ...current,
        samples: [...current.samples, ...newSamples].slice(-600),
      }))
    }, 100)

    return () => window.clearInterval(timer)
  }, [flight.simulator, flight.startTimestampUnixMs, isRunning, playbackRate])

  const currentSample = flight.samples[flight.samples.length - 1]
  const previousSample = flight.samples[flight.samples.length - 2] ?? currentSample
  const elapsedSeconds =
    (currentSample.timestampUnixMs - flight.startTimestampUnixMs) / 1_000
  const isComplete = elapsedSeconds >= STABTRAJ_REFERENCE.flightDurationSeconds
  const parachuteDeployment = Math.max(
    0,
    Math.min(
      1,
      (elapsedSeconds - STABTRAJ_REFERENCE.apogeeSeconds) / PARACHUTE_DEPLOYMENT_SECONDS,
    ),
  )
  const verticalSpeed =
    (currentSample.barometricAltitudeM - previousSample.barometricAltitudeM) * 10
  const angles = orientationAngles(currentSample)
  const chartSamples = useMemo(() => flight.samples.slice(-120), [flight.samples])
  const trajectory = useMemo(
    () => flight.samples.map((sample) => sample.localPositionEstimateM),
    [flight.samples],
  )

  const altitudeMaximum = Math.max(
    40,
    ...flight.samples.map((sample) => sample.barometricAltitudeM),
  )
  const altitudePath = useMemo(() => {
    const points = chartSamples.map((sample, index) => {
      const x = (index / Math.max(chartSamples.length - 1, 1)) * 1_000
      const y = 206 - (sample.barometricAltitudeM / altitudeMaximum) * 176
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
    })
    return points.join(' ')
  }, [altitudeMaximum, chartSamples])

  function handleCadSelection(file: File | undefined): void {
    if (!file) return

    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!extension || !['glb', 'gltf', 'obj', 'stl', 'step', 'stp'].includes(extension)) {
      setCadError('Formats acceptés : STEP/STP, GLB/glTF, OBJ ou STL.')
      return
    }

    setCadError('')
    setCadFile(file)
  }

  function resetSimulation(): void {
    setFlight(createFlightSession())
    setIsRunning(true)
  }

  function togglePlaybackRate(): void {
    setPlaybackRate((rate) => (rate === 1 ? 2 : rate === 2 ? 4 : 1))
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="C’Space Flight Lab">
          <span className="brand-mark">C</span>
          <span className="brand-copy">
            <strong>C’SPACE</strong>
            <small>FLIGHT LAB</small>
          </span>
        </a>

        <div className="side-label">MISSION</div>
        <button className="nav-item active" type="button">
          <Activity size={17} />
          <span>Tableau de vol</span>
          <span className="nav-indicator" />
        </button>
        <button className="nav-item" type="button" disabled title="Disponible dans une prochaine version">
          <Database size={17} />
          <span>Enregistrements</span>
          <span className="nav-count">—</span>
        </button>
        <button className="nav-item" type="button" disabled title="Disponible dans une prochaine version">
          <Compass size={17} />
          <span>Configuration</span>
        </button>

        <div className="side-spacer" />
        <div className="sidebar-note">
          <span className="note-icon"><Radio size={16} /></span>
          <strong>Prototype local</strong>
          <p>La connexion à la carte SD et à la radio sera ajoutée après validation du format des données.</p>
        </div>
        <div className="user-chip">
          <span className="user-avatar">CS</span>
          <span><strong>Équipe C’Space</strong><small>Mode simulation</small></span>
          <span className="user-dot" />
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>MISSIONS</span><b>/</b><strong>SIMULATION DE VOL</strong></div>
          <div className="topbar-right">
            <span className="system-status"><i /> SYSTÈMES NOMINAUX</span>
            <span className="topbar-divider" />
            <span className="clock-label">C’SPACE · AVIONIQUE</span>
          </div>
        </header>

        <div className="dashboard">
          <section className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> CENTRE DE TÉLÉMÉTRIE <span className="eyebrow-sep">/</span> VOL 001</div>
              <h1>Trajectoire <span>&amp;</span> attitude</h1>
              <p>
                Profil StabTraj · {STABTRAJ_REFERENCE.rocketMassKg.toFixed(2)} kg ·
                apogée {STABTRAJ_REFERENCE.apogeeAltitudeM.toFixed(0)} m à
                {' '}{STABTRAJ_REFERENCE.apogeeSeconds.toFixed(2)} s.
              </p>
            </div>
            <div className="heading-actions">
              <div className="simulation-pill"><span className="pulse-dot" /> DONNÉES SIMULÉES</div>
              <button
                className="speed-button"
                type="button"
                aria-label={`Vitesse ${playbackRate} fois. Cliquer pour changer.`}
                title="Changer la vitesse de lecture"
                onClick={togglePlaybackRate}
              >
                <FastForward size={14} />
                <span>×{playbackRate}</span>
              </button>
              <button className="icon-button" type="button" aria-label="Réinitialiser la simulation" onClick={resetSimulation}>
                <RotateCcw size={16} />
              </button>
              <button
                className="run-button"
                type="button"
                onClick={() => {
                  if (isComplete) resetSimulation()
                  else setIsRunning((running) => !running)
                }}
              >
                {isRunning ? <Pause size={15} /> : <Play size={15} />}
                {isComplete ? 'Rejouer' : isRunning ? 'Pause' : 'Reprendre'}
              </button>
            </div>
          </section>

          <section className="metric-grid" aria-label="Mesures principales">
            <article className="metric-card altitude-card">
              <div className="metric-head"><span>ALTITUDE BAROMÉTRIQUE</span><span className="metric-icon"><ArrowUpRight size={15} /></span></div>
              <div className="metric-reading">{currentSample.barometricAltitudeM.toFixed(1)}<small>m</small></div>
              <div className="metric-foot"><span className="metric-live"><i /> LIVE</span><span>pression atmosphérique</span></div>
              <div className="metric-spark"><span style={{ height: `${Math.min(94, 12 + currentSample.barometricAltitudeM / altitudeMaximum * 80)}%` }} /></div>
            </article>
            <article className="metric-card">
              <div className="metric-head"><span>VITESSE VERTICALE</span><span className="metric-icon"><Gauge size={15} /></span></div>
              <div className="metric-reading">{verticalSpeed.toFixed(1)}<small>m/s</small></div>
              <div className="metric-foot"><span className="metric-neutral">DÉRIVÉE</span><span>calculée depuis l’altimètre</span></div>
            </article>
            <article className="metric-card">
              <div className="metric-head"><span>PRESSION</span><span className="metric-icon"><Waves size={15} /></span></div>
              <div className="metric-reading">{(currentSample.pressurePa / 100).toFixed(1)}<small>hPa</small></div>
              <div className="metric-foot"><span className="metric-neutral">BAROMÈTRE</span><span>MS5607 / BMP390 à confirmer</span></div>
            </article>
            <article className="metric-card">
              <div className="metric-head"><span>TEMPS DE VOL</span><span className="metric-icon"><Activity size={15} /></span></div>
              <div className="metric-reading metric-time">{formatElapsed(elapsedSeconds)}</div>
              <div className="metric-foot"><span className="metric-live"><i /> {flightPhase(elapsedSeconds).toUpperCase()}</span><span>simulation déterministe</span></div>
            </article>
          </section>

          <section className="visual-grid">
            <article className="panel scene-panel">
              <div className="panel-header">
                <div>
                  <div className="panel-title"><span className="panel-title-mark" /> VUE 3D DU VOL</div>
                  <div className="panel-subtitle">Repère local ENU <span>·</span> référence + dérive IMU simulée</div>
                </div>
                <label className="upload-button">
                  <Upload size={15} />
                  <span>Changer CAO</span>
                  <input
                    type="file"
                    accept=".glb,.gltf,.obj,.stl,.step,.stp"
                    onChange={(event) => handleCadSelection(event.target.files?.[0])}
                  />
                </label>
              </div>
              {cadError && <p className="inline-error" role="alert">{cadError}</p>}
              <div className="scene-wrap">
                <div className="scene-label scene-label-top"><span className="scene-label-dot" /> {cadFile?.name ?? DEFAULT_CAD_MODEL_NAME}</div>
                <Suspense fallback={<div className="viewer-loading">Chargement du rendu 3D…</div>}>
                  <RocketViewer
                    orientation={angles}
                    cadFile={cadFile}
                    parachuteDeployment={parachuteDeployment}
                    trajectory={trajectory}
                  />
                </Suspense>
                <div className="axis-legend"><span><i className="axis-x" /> EST</span><span><i className="axis-y" /> HAUT</span><span><i className="axis-z" /> NORD</span></div>
                <div className="scene-label scene-label-bottom">TRAJECTOIRE INERTIELLE <span>·</span> DÉRIVE IMU ILLUSTRÉE</div>
              </div>
              <div className="orientation-strip">
                <div className="orientation-heading"><Compass size={15} /><span>ATTITUDE</span></div>
                <div className="angle-item"><span>ROLL</span><strong>{angles.roll.toFixed(1)}<small>°</small></strong></div>
                <div className="angle-item"><span>PITCH</span><strong>{angles.pitch.toFixed(1)}<small>°</small></strong></div>
                <div className="angle-item"><span>YAW</span><strong>{angles.yaw.toFixed(1)}<small>°</small></strong></div>
                <div className="orientation-note">Quaternion IMU <span>·</span> LSM6DSO32</div>
              </div>
            </article>

            <div className="insight-column">
              <article className="panel chart-panel">
                <div className="panel-header chart-header">
                  <div>
                    <div className="panel-title"><span className="panel-title-mark" /> PROFIL D’ALTITUDE</div>
                    <div className="panel-subtitle">StabTraj <span>·</span> apogée à {STABTRAJ_REFERENCE.apogeeSeconds.toFixed(2)} s</div>
                  </div>
                  <div className="chart-current">{currentSample.barometricAltitudeM.toFixed(0)}<small>m</small></div>
                </div>
                <div className="chart-area">
                  <div className="chart-y-labels"><span>{altitudeMaximum.toFixed(0)} m</span><span>{(altitudeMaximum / 2).toFixed(0)} m</span><span>0 m</span></div>
                  <svg className="altitude-chart" viewBox="0 0 1000 220" preserveAspectRatio="none" role="img" aria-label="Courbe simulée de l’altitude barométrique">
                    <defs>
                      <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#b6fa53" stopOpacity=".2" />
                        <stop offset="100%" stopColor="#b6fa53" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path className="chart-grid-line" d="M0 30H1000 M0 118H1000 M0 206H1000" />
                    <path className="chart-area-fill" d={`${altitudePath} L 1000 206 L 0 206 Z`} />
                    <path className="chart-line" d={altitudePath} />
                  </svg>
                </div>
                <div className="chart-time-labels"><span>−12 s</span><span>−8 s</span><span>−4 s</span><span>MAINTENANT</span></div>
                <div className="chart-legend"><i /> ALTITUDE ESTIMÉE <span className="chart-hint">Altitude relative au point de départ</span></div>
              </article>

              <article className="panel sensor-panel">
                <div className="panel-header sensor-header">
                  <div>
                    <div className="panel-title"><span className="panel-title-mark" /> CHAÎNE CAPTEURS</div>
                    <div className="panel-subtitle">Composants relevés dans la liste d’achat</div>
                  </div>
                  <span className="sensor-count">03</span>
                </div>
                <div className="sensor-row">
                  <span className="sensor-symbol imu"><Activity size={16} /></span>
                  <div className="sensor-copy"><strong>LSM6DSO32</strong><small>Accéléromètre + gyroscope · 6 axes</small></div>
                  <span className="sensor-status sim">SIM</span>
                </div>
                <div className="sensor-row">
                  <span className="sensor-symbol baro"><Waves size={16} /></span>
                  <div className="sensor-copy"><strong>MS5607 / BMP390</strong><small>Pression · modèle à arbitrer</small></div>
                  <span className="sensor-status sim">SIM</span>
                </div>
                <div className="sensor-row">
                  <span className="sensor-symbol sd"><Database size={16} /></span>
                  <div className="sensor-copy"><strong>microSD</strong><small>Journal de vol · format à définir</small></div>
                  <span className="sensor-status pending">À VENIR</span>
                </div>
                <div className="sensor-foot"><span className="sensor-foot-dot" /> ESP32 indiqué comme microcontrôleur provisoire</div>
              </article>
            </div>
          </section>

          <footer className="dashboard-footer">
            <span><i /> FLUX SYNTHÉTIQUE LOCAL <b>·</b> 10 ÉCHANTILLONS / S</span>
            <span>Profil de référence interpolé ; l’intégration IMU dérive sans référence externe.</span>
            <span>{currentSample.localPositionEstimateM.x.toFixed(1)} E <b>/</b> {currentSample.localPositionEstimateM.y.toFixed(1)} N <b>/</b> {currentSample.localPositionEstimateM.z.toFixed(1)} U <small>m</small></span>
          </footer>
        </div>
      </main>
    </div>
  )
}

export default App
