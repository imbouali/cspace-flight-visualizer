import { useMemo } from "react";
import { DoubleSide, Quaternion, Vector3 } from "three";

export interface ParachuteProps {
  deployment: number;
}

const PANEL_COUNT = 8;
const ATTACHMENT_Y = 1.35;
const CANOPY_RADIUS = 0.82;
const CANOPY_RISE = 0.68;
const CANOPY_HEIGHT = 0.92;
const PANEL_COLORS = ["#f06436", "#f7f3e8"] as const;

function ShroudLine({ angle, deployment }: { angle: number; deployment: number }) {
  const { position, quaternion, length } = useMemo(() => {
    const upper = new Vector3(
      Math.cos(angle) * CANOPY_RADIUS * deployment,
      ATTACHMENT_Y + CANOPY_HEIGHT * deployment,
      Math.sin(angle) * CANOPY_RADIUS * deployment,
    );
    const lower = new Vector3(
      Math.cos(angle) * 0.18,
      ATTACHMENT_Y,
      Math.sin(angle) * 0.18,
    );
    const direction = upper.clone().sub(lower);
    const lineLength = direction.length();
    const rotation = new Quaternion().setFromUnitVectors(
      new Vector3(0, 1, 0),
      direction.normalize(),
    );

    return {
      position: lower.add(upper).multiplyScalar(0.5).toArray(),
      quaternion: rotation.toArray() as [number, number, number, number],
      length: lineLength,
    };
  }, [angle, deployment]);

  return (
    <mesh position={position} quaternion={quaternion} scale={[1, length, 1]}>
      <cylinderGeometry args={[0.006, 0.006, 1, 6]} />
      <meshStandardMaterial color="#d7dce2" roughness={0.75} />
    </mesh>
  );
}

export default function Parachute({ deployment }: ParachuteProps) {
  const amount = Number.isFinite(deployment)
    ? Math.max(0, Math.min(1, deployment))
    : 0;

  if (amount === 0) return null;

  const eased = amount * amount * (3 - 2 * amount);

  return (
    <group>
      {Array.from({ length: PANEL_COUNT }, (_, index) => (
        <mesh
          key={`panel-${index}`}
          position={[0, ATTACHMENT_Y + CANOPY_HEIGHT * eased, 0]}
          scale={[CANOPY_RADIUS * eased, CANOPY_RISE * eased, CANOPY_RADIUS * eased]}
          castShadow
          receiveShadow
        >
          <sphereGeometry
            args={[
              1,
              12,
              10,
              (index * Math.PI * 2) / PANEL_COUNT,
              (Math.PI * 2) / PANEL_COUNT,
              0,
              Math.PI / 2,
            ]}
          />
          <meshStandardMaterial
            color={PANEL_COLORS[index % PANEL_COLORS.length]}
            roughness={0.68}
            side={DoubleSide}
          />
        </mesh>
      ))}
      {Array.from({ length: PANEL_COUNT }, (_, index) => (
        <ShroudLine
          key={`line-${index}`}
          angle={(index * Math.PI * 2) / PANEL_COUNT}
          deployment={eased}
        />
      ))}
    </group>
  );
}
