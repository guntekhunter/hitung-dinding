import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.6/",
);

const MODEL_TURN = Math.PI / 2;

let renderer: THREE.WebGLRenderer | null = null;
const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader); // must be set before loading
loader.setCrossOrigin("anonymous");
const gltfCache = new Map<string, Promise<THREE.Group>>();
const imageCache = new Map<string, HTMLImageElement>();
const pendingCache = new Map<string, Promise<HTMLImageElement>>();

function getRenderer(): THREE.WebGLRenderer {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(2);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  return renderer;
}

function loadModel(url: string): Promise<THREE.Group> {
  let p = gltfCache.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          gltfCache.delete(url);
          reject(err);
        },
      );
    });
    gltfCache.set(url, p);
  }
  return p;
}

export interface SnapshotParams {
  modelUrl: string;
  widthMeters: number;
  lengthMeters: number;
  heightMeters: number;
  /** Relative yaw in radians: item yaw relative to the wall face normal */
  relYawRad: number;
  /** Target pixel size (max side clamped for fast rendering) */
  pixelWidth: number;
  pixelHeight: number;
}

export function getGlbElevationSnapshot(
  params: SnapshotParams,
): Promise<HTMLImageElement> {
  const {
    modelUrl,
    widthMeters,
    lengthMeters,
    heightMeters,
    relYawRad,
    pixelWidth,
    pixelHeight,
  } = params;

  const angleDeg = Math.round((relYawRad * 180) / Math.PI / 5) * 5;
  const key = `${modelUrl}|${widthMeters.toFixed(2)}|${lengthMeters.toFixed(2)}|${heightMeters.toFixed(2)}|${angleDeg}`;

  const cached = imageCache.get(key);
  if (cached) return Promise.resolve(cached);

  const pending = pendingCache.get(key);
  if (pending) return pending;

  const promise = (async () => {
    const baseScene = await loadModel(modelUrl);

    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1.3));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
    keyLight.position.set(2, 4, 5);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xf1f5f9, 0.5);
    fillLight.position.set(-3, 2, 3);
    scene.add(fillLight);

    // Same orientation/scaling as FornitureLayer.tsx
    const turned = new THREE.Group();
    turned.add(baseScene.clone(true));
    turned.rotation.y = MODEL_TURN;

    const rawBox = new THREE.Box3().setFromObject(turned);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const rawCenter = rawBox.getCenter(new THREE.Vector3());
    const sx = rawSize.x > 0.001 ? widthMeters / rawSize.x : 1;
    const sy = rawSize.y > 0.001 ? heightMeters / rawSize.y : 1;
    const sz = rawSize.z > 0.001 ? lengthMeters / rawSize.z : 1;

    const scaled = new THREE.Group();
    scaled.add(turned);
    scaled.scale.set(sx, sy, sz);
    scaled.position.set(
      -rawCenter.x * sx,
      -rawBox.min.y * sy,
      -rawCenter.z * sz,
    );

    const root = new THREE.Group();
    root.add(scaled);
    root.rotation.y = (angleDeg * Math.PI) / 180;
    scene.add(root);

    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const maxDim = 320;
    const aspect = Math.max(0.1, size.x / Math.max(0.001, size.y));
    const renderW =
      aspect >= 1 ? maxDim : Math.max(48, Math.round(maxDim * aspect));
    const renderH =
      aspect >= 1 ? Math.max(48, Math.round(maxDim / aspect)) : maxDim;

    const r = getRenderer();
    r.setSize(renderW, renderH, false);

    const halfW = Math.max(0.01, size.x / 2);
    const halfH = Math.max(0.01, size.y / 2);
    const cam = new THREE.OrthographicCamera(
      -halfW,
      halfW,
      halfH,
      -halfH,
      0.01,
      50,
    );
    cam.position.set(center.x, center.y, box.max.z + 5);
    cam.lookAt(center.x, center.y, center.z);

    r.render(scene, cam);
    const dataUrl = r.domElement.toDataURL("image/png");

    // Suppress unused parameter warning while keeping API clear
    void pixelWidth;
    void pixelHeight;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });

    imageCache.set(key, img);
    pendingCache.delete(key);
    return img;
  })();

  pendingCache.set(key, promise);
  promise.catch((err) => {
    console.warn("[glbSnapshot] failed for", modelUrl, err);
    pendingCache.delete(key);
  });
  return promise;
}
