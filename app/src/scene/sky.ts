import * as THREE from "three";

export const SUN = new THREE.Vector3(-0.53, 0.68, 0.5).normalize();
export const HAZE = new THREE.Color(0xdbe6ec);

/** A clear morning sky: pale at the horizon, blue above, warm near the sun. */
export function skyDome(radius: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { sun: { value: SUN }, haze: { value: HAZE }, high: { value: new THREE.Color(0x6fa6d6) }, ground: { value: new THREE.Color(0xd8d5cb) } },
    vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 d; uniform vec3 sun, haze, high, ground;
      void main(){ vec3 n = normalize(d); float up = max(n.y, 0.0);
        vec3 c = mix(haze, high, pow(up, 0.55)); float s = max(dot(n, sun), 0.0);
        c += vec3(1.0, 0.86, 0.62) * (pow(s, 6.0) * 0.16 + pow(s, 220.0) * 1.6);
        if (n.y < 0.0) c = mix(haze, ground, min(1.0, -n.y * 6.0));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), material);
  dome.renderOrder = -200;
  return dome;
}

/** What shiny surfaces reflect. */
export function skyReflection(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene(), maker = new THREE.PMREMGenerator(renderer);
  scene.add(skyDome(50));
  const { texture } = maker.fromScene(scene, 0.01);
  maker.dispose();
  return texture;
}
