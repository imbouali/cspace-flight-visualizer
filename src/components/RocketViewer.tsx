import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line as ThreeLine,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  Texture,
  Vector3 as ThreeVector3,
} from "three";
import type { Object3D } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import type { Vector3 } from "../lib/telemetry";
import { importStepModel } from "../lib/stepImport";
import Parachute from "./Parachute";

const DEFAULT_CAD_FILE_NAME = "fusee.stp";
const DEFAULT_CAD_URL = `${import.meta.env.BASE_URL}models/${DEFAULT_CAD_FILE_NAME}`;

export interface RocketViewerProps {
  orientation: {
    roll: number;
    pitch: number;
    yaw: number;
  };
  cadFile: File | null;
  parachuteDeployment: number;
  trajectory: Vector3[];
}

type LoadState =
  | { kind: "idle" }
  | { kind: "loading"; fileName: string }
  | { kind: "loaded"; fileName: string }
  | { kind: "error"; fileName: string; message: string };

function disposeObject(object: Object3D) {
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const mesh = child;
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((material) => {
      Object.values(material).forEach((value) => {
        if (value instanceof Texture) value.dispose();
      });
      material.dispose();
    });
  });
}

function SyntheticRocket() {
  return (
    <group>
      <mesh position={[0, 0, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.34, 0.42, 1.65, 32]} />
        <meshStandardMaterial color="#e7eef7" metalness={0.25} roughness={0.38} />
      </mesh>
      <mesh position={[0, 1.18, 0]} castShadow>
        <coneGeometry args={[0.34, 0.72, 32]} />
        <meshStandardMaterial color="#f06436" metalness={0.15} roughness={0.45} />
      </mesh>
      <mesh position={[0, -0.94, 0]} castShadow>
        <cylinderGeometry args={[0.39, 0.31, 0.24, 32]} />
        <meshStandardMaterial color="#f06436" metalness={0.15} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.2, 0.335]} castShadow>
        <sphereGeometry args={[0.12, 24, 16]} />
        <meshStandardMaterial color="#37b8d5" metalness={0.45} roughness={0.22} />
      </mesh>
      {[0, 1, 2, 3].map((index) => (
        <group key={index} rotation={[0, (index * Math.PI) / 2, 0]}>
          <mesh position={[0, -0.58, 0.37]} rotation={[0, 0, -0.12]} castShadow>
            <boxGeometry args={[0.1, 0.55, 0.42]} />
            <meshStandardMaterial color="#f06436" metalness={0.15} roughness={0.45} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function ImportedModel({ object }: { object: Object3D }) {
  const { position, scale } = useMemo(() => {
    const bounds = new Box3().setFromObject(object);
    const center = bounds.getCenter(new ThreeVector3());
    const size = bounds.getSize(new ThreeVector3());
    const largestDimension = Math.max(size.x, size.y, size.z);
    const modelScale = largestDimension > 0 ? 2.8 / largestDimension : 1;
    return {
      position: center.multiplyScalar(-modelScale).toArray(),
      scale: modelScale,
    };
  }, [object]);

  return (
    <group scale={scale} position={position}>
      <primitive object={object} />
    </group>
  );
}

function TrajectoryPath({ points }: { points: ThreeVector3[] }) {
  const line = useMemo(
    () => {
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        "position",
        new Float32BufferAttribute(new Float32Array(600 * 3), 3),
      );
      geometry.setDrawRange(0, 0);
      return new ThreeLine(geometry, new LineBasicMaterial({ color: "#37c8e8" }));
    },
    [],
  );

  useLayoutEffect(() => {
    let position = line.geometry.getAttribute("position");
    if (points.length > position.count) {
      position = new Float32BufferAttribute(
        new Float32Array(Math.max(points.length, position.count * 2) * 3),
        3,
      );
      line.geometry.setAttribute("position", position);
    }

    points.forEach((point, index) => position.setXYZ(index, point.x, point.y, point.z));
    position.needsUpdate = true;
    line.geometry.setDrawRange(0, points.length);
    if (points.length > 0) {
      if (line.geometry.boundingSphere) {
        line.geometry.boundingSphere.setFromPoints(points);
      } else {
        line.geometry.computeBoundingSphere();
      }
    }
  }, [line, points]);

  useEffect(
    () => () => {
      line.geometry.dispose();
      line.material.dispose();
    },
    [line],
  );

  return (
    <group>
      {points.length > 1 && <primitive object={line} />}
      {points.length > 0 && (
        <mesh position={points[points.length - 1].toArray()}>
          <sphereGeometry args={[0.09, 16, 12]} />
          <meshStandardMaterial color="#61e294" emissive="#164b2b" />
        </mesh>
      )}
    </group>
  );
}

function CameraControls() {
  const { camera, gl } = useThree();

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.minDistance = 2;
    controls.maxDistance = 20;
    controls.target.set(0, 0, 0);
    controls.update();
    return () => controls.dispose();
  }, [camera, gl]);

  return null;
}

export default function RocketViewer({
  orientation,
  cadFile,
  parachuteDeployment,
  trajectory,
}: RocketViewerProps) {
  const [loadResult, setLoadResult] = useState<{
    file: File | null;
    model: Object3D | null;
    state: LoadState;
  }>({
    file: null,
    model: null,
    state: { kind: "loading", fileName: DEFAULT_CAD_FILE_NAME },
  });
  const model = loadResult.file === cadFile ? loadResult.model : null;
  const loadState =
    loadResult.file === cadFile
      ? loadResult.state
      : cadFile
        ? { kind: "loading" as const, fileName: cadFile.name }
        : { kind: "loading" as const, fileName: DEFAULT_CAD_FILE_NAME };
  const trajectoryLayout = useMemo(() => {
    const finitePoints = trajectory.filter(
      (point) => Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z),
    );
    if (finitePoints.length === 0) {
      return { points: [] as ThreeVector3[], rocketPosition: [0, 0, 0] as [number, number, number] };
    }

    let minEast = Infinity;
    let maxEast = -Infinity;
    let minUp = Infinity;
    let maxUp = -Infinity;
    let minNorth = Infinity;
    let maxNorth = -Infinity;
    finitePoints.forEach((point) => {
      minEast = Math.min(minEast, point.x);
      maxEast = Math.max(maxEast, point.x);
      minUp = Math.min(minUp, point.z);
      maxUp = Math.max(maxUp, point.z);
      minNorth = Math.min(minNorth, point.y);
      maxNorth = Math.max(maxNorth, point.y);
    });
    const center = {
      east: (minEast + maxEast) / 2,
      up: (minUp + maxUp) / 2,
      north: (minNorth + maxNorth) / 2,
    };
    const extent = Math.max(
      maxEast - minEast,
      maxUp - minUp,
      maxNorth - minNorth,
    );
    const scale = extent > 0 ? Math.min(4.5 / extent, 1000) : 1;
    const mapPoint = (point: Vector3) =>
      new ThreeVector3(
        (point.x - center.east) * scale,
        (point.z - center.up) * scale,
        (point.y - center.north) * scale,
      );
    const points = finitePoints.map(mapPoint);
    return {
      points,
      rocketPosition: points[points.length - 1].toArray() as [number, number, number],
    };
  }, [trajectory]);

  useEffect(() => {
    let active = true;
    let loadedObject: Object3D | null = null;
    const fileName = cadFile?.name ?? DEFAULT_CAD_FILE_NAME;
    const extension = fileName.split(".").pop()?.toLowerCase();

    const fail = (message: string) => {
      if (active) {
        setLoadResult({
          file: cadFile,
          model: null,
          state: { kind: "error", fileName, message },
        });
      }
    };

    const load = async () => {
      try {
        const data = cadFile
          ? await cadFile.arrayBuffer()
          : await fetch(DEFAULT_CAD_URL).then((response) => {
              if (!response.ok) {
                throw new Error(`Le modèle CAO par défaut est inaccessible (${response.status}).`);
              }
              return response.arrayBuffer();
            });
        let object: Object3D;
        if (extension === "gltf" || extension === "glb") {
          object = await new Promise<Object3D>((resolve, reject) => {
            new GLTFLoader().parse(data, "", (result) => resolve(result.scene), reject);
          });
        } else if (extension === "obj") {
          object = new OBJLoader().parse(new TextDecoder().decode(data));
        } else if (extension === "stl") {
          const geometry = new STLLoader().parse(data);
          const material = new MeshStandardMaterial({ color: "#91a8c0", metalness: 0.2, roughness: 0.55 });
          const mesh = new Mesh(geometry, material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          object = new Group();
          object.add(mesh);
        } else if (extension === "step" || extension === "stp") {
          object = await importStepModel(data);
        } else {
          fail("Format non pris en charge. Choisissez un fichier .step, .stp, .gltf, .glb, .obj ou .stl.");
          return;
        }

        const bounds = new Box3().setFromObject(object);
        if (bounds.isEmpty() || bounds.getSize(new ThreeVector3()).length() === 0) {
          disposeObject(object);
          fail("Le fichier ne contient aucune géométrie 3D visible.");
          return;
        }

        if (!active) {
          disposeObject(object);
          return;
        }
        loadedObject = object;
        setLoadResult({
          file: cadFile,
          model: object,
          state: { kind: "loaded", fileName },
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : "Erreur de lecture inconnue.";
        fail(`Impossible de charger ce modèle : ${detail}`);
      }
    };

    void load();

    return () => {
      active = false;
      if (loadedObject) disposeObject(loadedObject);
    };
  }, [cadFile]);

  const statusText =
    loadState.kind === "loading"
      ? `Chargement de ${loadState.fileName}…`
      : loadState.kind === "loaded"
        ? `Modèle importé : ${loadState.fileName}`
        : loadState.kind === "error"
          ? `${loadState.message} Affichage de la fusée de démonstration.`
          : "Fusée de démonstration — importez un modèle CAO pour le remplacer.";

  return (
    <div className="rocket-viewer" aria-label="Visualiseur 3D de fusée">
      <div className="rocket-canvas">
        <Canvas camera={{ position: [5.5, 4, 8.5], fov: 52 }}>
          <color attach="background" args={["#0b1420"]} />
          <ambientLight intensity={1.4} />
          <directionalLight position={[4, 7, 5]} intensity={3} castShadow />
          <directionalLight position={[-4, 2, -3]} intensity={1.1} color="#78a9ff" />
          <gridHelper args={[12, 24, "#31465a", "#1c2b3a"]} position={[0, -1.6, 0]} />
          <TrajectoryPath points={trajectoryLayout.points} />
          <group position={trajectoryLayout.rocketPosition}>
            <group
              rotation={[
                (orientation.pitch * Math.PI) / 180,
                (orientation.yaw * Math.PI) / 180,
                (orientation.roll * Math.PI) / 180,
              ]}
            >
              {model ? <ImportedModel object={model} /> : loadState.kind === "error" ? <SyntheticRocket /> : null}
            </group>
            <Parachute deployment={parachuteDeployment} />
          </group>
          <CameraControls />
        </Canvas>
      </div>

      <div
        className={`viewer-status ${loadState.kind}`}
        role={loadState.kind === "error" ? "alert" : "status"}
        aria-live="polite"
      >
        {statusText}
        {loadState.kind === "loading" && " — modèle CAO en cours de chargement."}
      </div>
    </div>
  );
}
