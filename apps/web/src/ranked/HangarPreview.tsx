import { useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import {
  AmbientLight,
  DirectionalLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Group,
} from "three";
import { createAircraftModels } from "../arcade/aircraft-models";
import { aircraftAppearance, type AircraftBuild } from "./cosmetics";

function release(models: Group[]) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  for (const model of models) {
    model.traverse((object) => {
      if (object instanceof Mesh) {
        geometries.add(object.geometry);
        materials.add(object.material as Material);
      }
    });
  }
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

export default function HangarPreview({
  build,
  name,
  paintName,
}: {
  build: AircraftBuild;
  name: string;
  paintName: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = useRef<(build: AircraftBuild, angle: number) => void>(null);
  const drag = useRef<{ id: number; x: number; angle: number }>(null);
  const [angle, setAngle] = useState(0);
  const [unavailable, setUnavailable] = useState(
    () => !("WebGL2RenderingContext" in window),
  );
  const [paint, wings, engines, tail] = build;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let renderer: WebGLRenderer;
    try {
      const context = element.getContext("webgl2", {
        alpha: true,
        antialias: true,
      });
      if (!context) throw new Error("WebGL 2 unavailable");
      renderer = new WebGLRenderer({ canvas: element, context });
    } catch {
      setUnavailable(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    const scene = new Scene();
    const camera = new PerspectiveCamera(33, 1, 0.1, 30);
    camera.position.set(0, 3.2, -6.8);
    camera.lookAt(0, 0.06, 0);
    const key = new DirectionalLight(0xffe3cd, 3);
    key.position.set(-3, 5, 2);
    const rim = new DirectionalLight(0xa6c8ff, 2.1);
    rim.position.set(3, 2, -5);
    scene.add(new AmbientLight(0xe7e5ef, 1.5), key, rim);
    let models: Group[] = [];
    let pilot: Group | undefined;
    let signature = "";
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    show.current = (next, rotation) => {
      const key = next.join(",");
      if (!pilot || signature !== key) {
        if (pilot) scene.remove(pilot);
        release(models);
        const appearance = aircraftAppearance(next);
        const aircraft = createAircraftModels(appearance.paint, appearance);
        pilot = aircraft.pilot;
        models = Object.values(aircraft);
        signature = key;
        scene.add(pilot);
      }
      pilot.rotation.y = 0.66 + rotation;
      resize();
    };
    return () => {
      show.current = null;
      observer.disconnect();
      release(models);
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    show.current?.([paint, wings, engines, tail], angle);
  }, [paint, wings, engines, tail, angle]);

  return (
    <div className="hangar-preview">
      {unavailable ? (
        <>
          <img
            src="/art/strait-run-flight.webp"
            alt="Hermes aircraft in flight"
          />
          <p>3D preview is unavailable in this browser.</p>
        </>
      ) : (
        <>
          <canvas
            ref={canvas}
            role="img"
            aria-label={`Aircraft preview with ${name}${name === paintName ? "" : ` in ${paintName}`}`}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              drag.current = { id: event.pointerId, x: event.clientX, angle };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const start = drag.current;
              if (start?.id === event.pointerId) {
                setAngle(start.angle + (event.clientX - start.x) / 85);
              }
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          />
          <div
            className="hangar-camera"
            role="group"
            aria-label="Aircraft camera"
          >
            <button type="button" onClick={() => setAngle(0)}>
              Front
            </button>
            <button type="button" onClick={() => setAngle(Math.PI / 2)}>
              Side
            </button>
            <button type="button" onClick={() => setAngle(Math.PI)}>
              Rear
            </button>
            <button
              type="button"
              aria-label="Rotate aircraft"
              title="Rotate aircraft"
              onClick={() =>
                setAngle((next) => (next + Math.PI / 4) % (2 * Math.PI))
              }
            >
              <RotateCw size={16} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
