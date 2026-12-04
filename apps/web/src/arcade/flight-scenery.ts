import {
  BackSide,
  Color,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import type { FlightEnvironment } from "./flight-environments";

const stripLength = 144;
const sun = new Vector3(0.29, 0.12, -1).normalize();

const noise = `
  uniform sampler2D sceneryGrain;
  float noise(vec2 p) {
    vec2 f = fract(p);
    vec2 sampleAt = floor(p) + f * f * (3.0 - 2.0 * f);
    return texture2D(sceneryGrain, (sampleAt + 0.5) / 64.0).r;
  }
`;

export function createFlightScenery(
  environment: FlightEnvironment,
  reducedMotion: boolean,
) {
  const palette = environment.scenery;
  const blueHour = environment.name === "Blue Hour";
  const skyTime = { value: 0 };
  // Share one small repeatable noise texture across the three scenery materials.
  const samples = new Uint8Array(64 * 64);
  let seed = 379;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    samples[i] = seed >>> 24;
  }
  const grain = new DataTexture(samples, 64, 64, RedFormat);
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.magFilter = grain.minFilter = LinearFilter;
  grain.needsUpdate = true;
  const sceneryGrain = { value: grain };
  const sky = new Mesh(
    new SphereGeometry(190, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        sceneryGrain,
        skyTime,
        night: { value: blueHour },
        motion: { value: !reducedMotion },
        zenith: { value: new Color(palette.zenith) },
        horizon: { value: new Color(palette.horizon) },
        cloud: { value: new Color(palette.cloud) },
        sunColor: { value: new Color(palette.sun) },
        sunDirection: { value: sun },
        sunStrength: { value: palette.sunStrength },
      },
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 direction;
        uniform vec3 zenith, horizon, cloud, sunColor, sunDirection;
        uniform float sunStrength, skyTime;
        uniform bool night, motion;
        float diagonalTrail(vec2 point, vec2 head) {
          vec2 delta = point - head;
          vec2 axis = normalize(vec2(1.0, -0.52));
          float along = dot(delta, axis);
          float across = abs(dot(delta, vec2(-axis.y, axis.x)));
          float trail = smoothstep(-0.12, 0.0, along) * (1.0 - smoothstep(0.0, 0.01, along));
          return trail * (1.0 - smoothstep(0.001, 0.004, across));
        }
        ${noise}
        void main() {
          vec3 ray = normalize(direction);
          float rise = max(0.0, ray.y);
          vec3 color = mix(horizon, zenith, smoothstep(0.0, night ? 0.43 : 0.68, rise));
          float distanceToSun = length(ray - sunDirection);
          color += sunColor * exp(-distanceToSun * 5.5) * 0.65 * sunStrength;
          color += sunColor * (1.0 - smoothstep(0.023, 0.033, distanceToSun)) * sunStrength;
          vec2 p = ray.xz * (3.0 / max(0.06, rise + 0.11));
          p += vec2(skyTime * 0.055, skyTime * 0.018);
          float density = noise(p) * 0.56 + noise(p * 2.13) * 0.28
                        + noise(p * 5.2) * 0.11 + noise(p * 9.4) * 0.05;
          float coverage = smoothstep(0.36, 0.73, density) * smoothstep(0.015, 0.23, rise);
          vec3 rim = cloud + sunColor * exp(-distanceToSun * 4.0) * sunStrength * 0.55;
          if (night) {
            vec2 skyPlane = ray.xy / max(0.36, -ray.z);
            vec2 cell = skyPlane * 67.0;
            vec2 location = floor(cell);
            float starSeed = noise(location);
            vec2 spark = fract(cell) - vec2(0.18 + 0.64 * noise(location + 19.0), 0.18 + 0.64 * noise(location + 31.0));
            float star = (1.0 - smoothstep(0.055, 0.17, length(spark))) * step(0.945, starSeed);
            float clearSky = (1.0 - coverage * 0.92) * smoothstep(0.07, 0.22, rise);
            color += vec3(0.74, 0.83, 1.0) * star * clearSky * 0.82;
            if (motion) {
              float passTime = mod(skyTime + 0.9, 16.0);
              vec2 head = vec2(-0.24, 0.38) + passTime * vec2(0.22, -0.106);
              float streak = diagonalTrail(skyPlane, head) *
                smoothstep(0.02, 0.23, passTime) * (1.0 - smoothstep(1.0, 1.8, passTime));
              vec2 satellite = vec2(-0.35 + mod(skyTime, 37.0) * 0.02, 0.25);
              vec2 satelliteOffset = (skyPlane - satellite) * vec2(1.0, 2.6);
              float satelliteLight = 1.0 - smoothstep(0.002, 0.010, length(satelliteOffset));
              color += vec3(0.55, 0.72, 0.83) * (streak * 0.8 + satelliteLight * 0.47) * clearSky;
            }
          }
          gl_FragColor = vec4(mix(color, rim, coverage * 0.86), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 1;

  const cliffs = new PlaneGeometry(190, stripLength, 120, 88);
  cliffs.rotateX(-Math.PI / 2);
  const vertices = cliffs.attributes.position;
  const colors: number[] = [];
  const stone = new Color(environment.terrain[0]);
  const ridge = new Color(environment.terrain[1]);
  const color = new Color();
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const phase = (vertices.getZ(i) * Math.PI * 2) / stripLength;
    const shore = 15 + Math.sin(phase * 2) * 3.4 + Math.cos(phase * 5) * 1.6;
    const inland = Math.max(0, Math.abs(x) - shore);
    const face = Math.min(1, inland / 13);
    const variation =
      Math.cos(phase * 4 + x * 0.21) * 3 +
      Math.sin(phase * 13 - x * 0.55) * 1.6;
    const elevation =
      -10 +
      face ** 0.66 * (27 + variation) +
      inland * 0.095 +
      Math.sin(phase * 21 + x * 0.9) * 1.1;
    vertices.setY(i, elevation);
    const strata =
      0.5 +
      0.24 * Math.sin(x * 1.7 + phase * 21) +
      0.17 * Math.cos(elevation * 1.7 + phase * 9);
    color.copy(stone).lerp(ridge, strata * (0.45 + face * 0.5));
    colors.push(color.r, color.g, color.b);
  }
  cliffs.setAttribute("color", new Float32BufferAttribute(colors, 3));
  cliffs.computeVertexNormals();
  const rock = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  rock.onBeforeCompile = (shader) => {
    shader.uniforms.sceneryGrain = sceneryGrain;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\n varying vec3 cliffPoint;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n cliffPoint = position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 cliffPoint;
        ${noise}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 face = vec2(cliffPoint.x + 0.52 * cliffPoint.z, cliffPoint.y);
        float fissures = noise(face * vec2(1.8, 0.26));
        float grain = noise(face * vec2(5.0, 3.0));
        float layer = sin(cliffPoint.y * 1.8 + noise(face * 0.35) * 3.3) * 0.5 + 0.5;
        diffuseColor.rgb *= 0.77 + 0.25 * fissures + 0.13 * grain + 0.07 * layer;
      `,
      );
  };
  const coast = Array.from({ length: 3 }, () => new Mesh(cliffs, rock));

  const water = new Mesh(
    new PlaneGeometry(190, 265).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: {
        sceneryGrain,
        sea: { value: new Color(palette.sea) },
        mist: { value: new Color(environment.fog[0]) },
        sunlight: { value: new Color(palette.sun) },
        strength: { value: palette.sunStrength },
        density: { value: environment.fog[1] },
        distanceFlown: { value: 0 },
      },
      vertexShader: `
        varying vec3 world;
        void main() {
          world = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 world;
        uniform vec3 sea, mist, sunlight;
        uniform float strength, density, distanceFlown;
        ${noise}
        void main() {
          vec2 water = vec2(world.x, world.z - distanceFlown);
          float wave = noise(water * vec2(0.72, 3.1)) * 0.62
                     + noise(water * vec2(1.4, 6.4)) * 0.38;
          float distanceToEye = distance(world, cameraPosition);
          float glint = exp(-abs(world.x - distanceToEye * 0.15 + 9.0) / 5.5);
          glint *= smoothstep(0.52, 0.89, wave) * strength;
          float mistAmount = 1.0 - exp(-pow(distanceToEye * density, 2.0));
          float phase = (water.y + 48.0) * 6.2831853 / 144.0;
          float shore = 15.0 + sin(phase * 2.0) * 3.4 + cos(phase * 5.0) * 1.6;
          float coast = abs(abs(water.x) - shore - 0.8);
          float foam = exp(-coast * 1.7) * smoothstep(0.58, 0.88, wave);
          vec3 color = sea * (0.65 + wave * 0.7) + sunlight * glint * 0.72;
          color += vec3(0.53, 0.57, 0.59) * foam * 0.65;
          gl_FragColor = vec4(mix(color, mist, mistAmount), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  water.position.set(0, -6, -105);

  return {
    objects: [sky, water, ...coast],
    dispose: () => grain.dispose(),
    update(cameraPosition: Vector3, seconds: number) {
      const distance = seconds * 18;
      skyTime.value = reducedMotion ? 0 : seconds;
      sky.position.copy(cameraPosition);
      water.material.uniforms.distanceFlown.value = distance;
      coast.forEach((mesh, i) => {
        mesh.position.z = (distance % stripLength) - 48 - i * stripLength;
      });
    },
  };
}
