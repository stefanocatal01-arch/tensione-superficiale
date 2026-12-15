"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Slider } from "@/components/ui/slider";

/* -------------------------------------------------------------------------- */
/*  Modello fisico                                                             */
/* -------------------------------------------------------------------------- */

const TRAMPOLINE_SIZE = 8;
const TRAMPOLINE_SEGMENTS = 48;
const SIGMA = TRAMPOLINE_SIZE / 4;
const MAX_DEFORMATION = 2.5;
const ARROW_BASE_SCALE = 0.65;
const ARROW_EXPONENT = 0.42;
const MAX_ARROW_LENGTH = 3.0;
const MIN_ARROW_LENGTH = 0.5;

function forceToLength(force: number) {
  const f = Math.max(force, 0.001);
  const len = ARROW_BASE_SCALE * Math.pow(f, ARROW_EXPONENT);
  return Math.max(MIN_ARROW_LENGTH, Math.min(len, MAX_ARROW_LENGTH));
}

const GRAVITY_PRESETS = [
  { label: "Luna", g: 1.62 },
  { label: "Marte", g: 3.71 },
  { label: "Terra", g: 9.81 },
  { label: "Giove", g: 24.79 },
] as const;

type Measures = {
  force: number;
  deformation: number;
  compression: number;
  elastic: number;
  angle: number;
  status: string;
};

/* -------------------------------------------------------------------------- */
/*  Freccia 3D                                                                 */
/* -------------------------------------------------------------------------- */

class ForceArrow {
  group = new THREE.Group();
  body: THREE.Mesh;
  head: THREE.Mesh;
  glowBody: THREE.Mesh;
  glowHead: THREE.Mesh;
  headContainer = new THREE.Group();

  constructor(color: number, glowColor: number) {
    const bodyGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 16);
    bodyGeo.translate(0, 0.5, 0);
    const headGeo = new THREE.ConeGeometry(0.15, 0.32, 20);
    headGeo.translate(0, 0.16, 0);

    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.4,
      roughness: 0.35,
      metalness: 0.3,
      toneMapped: false,
    });
    this.body = new THREE.Mesh(bodyGeo, mat);
    this.head = new THREE.Mesh(headGeo, mat);

    const glowBodyGeo = new THREE.CylinderGeometry(0.11, 0.11, 1, 16);
    glowBodyGeo.translate(0, 0.5, 0);
    const glowHeadGeo = new THREE.ConeGeometry(0.23, 0.32, 20);
    glowHeadGeo.translate(0, 0.16, 0);
    const glowMat = new THREE.MeshBasicMaterial({
      color: glowColor,
      transparent: true,
      opacity: 0.35,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.glowBody = new THREE.Mesh(glowBodyGeo, glowMat);
    this.glowHead = new THREE.Mesh(glowHeadGeo, glowMat);

    this.headContainer.add(this.head);
    this.headContainer.add(this.glowHead);
    this.group.add(this.body);
    this.group.add(this.glowBody);
    this.group.add(this.headContainer);
  }
  setDirection(dir: THREE.Vector3) {
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    this.group.quaternion.copy(q);
  }
  setLength(len: number) {
    const safe = Math.max(len, 0.001);
    this.body.scale.y = safe;
    this.glowBody.scale.y = safe;
    this.headContainer.position.y = safe;
  }
  setPosition(pos: THREE.Vector3) { this.group.position.copy(pos); }
  setVisible(v: boolean) { this.group.visible = v; }
  dispose() {
    this.body.geometry.dispose();
    this.head.geometry.dispose();
    this.glowBody.geometry.dispose();
    this.glowHead.geometry.dispose();
    (this.body.material as THREE.Material).dispose();
    (this.glowBody.material as THREE.Material).dispose();
  }
}

/* -------------------------------------------------------------------------- */
/*  Pagina                                                                     */
/* -------------------------------------------------------------------------- */

export default function Page() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const [hasWeight, setHasWeight] = useState(true);
  const [mass, setMass] = useState(5);
  const [gravity, setGravity] = useState(9.81);
  const [k, setK] = useState(50);
  const [kBody, setKBody] = useState(200);
  const [numDirections, setNumDirections] = useState(8);
  const [measures, setMeasures] = useState<Measures>({
    force: 49.05, deformation: 0.98, compression: 0.25, elastic: 14.0, angle: 26.6, status: "Equilibrio raggiunto",
  });

  const stateRef = useRef({ hasWeight, mass, gravity, k, kBody, numDirections });
  useEffect(() => { stateRef.current = { hasWeight, mass, gravity, k, kBody, numDirections }; }, [hasWeight, mass, gravity, k, kBody, numDirections]);

  const resetViewRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x060b16, 1);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x060b16, 18, 38);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(9, 7, 11);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 5;
    controls.maxDistance = 25;
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.target.set(0, -0.5, 0);

    scene.add(new THREE.AmbientLight(0x404060, 0.6));

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.3);
    keyLight.position.set(8, 12, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -8;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.bias = -0.0008;
    keyLight.shadow.radius = 4;
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x67e8f9, 0.35);
    fillLight.position.set(-6, 4, -5);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xa78bfa, 0.3);
    rimLight.position.set(0, 3, -8);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x070c18, roughness: 0.95, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3.5;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(50, 50, 0x1e3a8a, 0x121a2e);
    grid.position.y = -3.49;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    scene.add(grid);

    const trampolineGeometry = new THREE.PlaneGeometry(TRAMPOLINE_SIZE, TRAMPOLINE_SIZE, TRAMPOLINE_SEGMENTS, TRAMPOLINE_SEGMENTS);
    trampolineGeometry.rotateX(-Math.PI / 2);
    const colorCount = (TRAMPOLINE_SEGMENTS + 1) * (TRAMPOLINE_SEGMENTS + 1);
    trampolineGeometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(colorCount * 3), 3));

    const trampolineMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25, side: THREE.DoubleSide });
    const trampoline = new THREE.Mesh(trampolineGeometry, trampolineMaterial);
    trampoline.receiveShadow = true;
    trampoline.castShadow = true;
    scene.add(trampoline);

    const wireMaterial = new THREE.MeshBasicMaterial({ color: 0x60a5fa, wireframe: true, transparent: true, opacity: 0.13 });
    const wireMesh = new THREE.Mesh(trampolineGeometry, wireMaterial);
    scene.add(wireMesh);

    const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.85 });
    const frameThickness = 0.18;
    const half = TRAMPOLINE_SIZE / 2;
    const frameLength = TRAMPOLINE_SIZE + frameThickness * 2;
    const frameConfigs: { pos: [number, number, number]; rot: [number, number, number] }[] = [
      { pos: [0, 0, -half], rot: [0, 0, Math.PI / 2] },
      { pos: [0, 0, half], rot: [0, 0, Math.PI / 2] },
      { pos: [-half, 0, 0], rot: [Math.PI / 2, 0, 0] },
      { pos: [half, 0, 0], rot: [Math.PI / 2, 0, 0] },
    ];
    frameConfigs.forEach(({ pos, rot }) => {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(frameThickness, frameThickness, frameLength, 24), frameMaterial);
      cyl.position.set(...pos);
      cyl.rotation.set(...rot);
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      scene.add(cyl);
    });
    ([[-half, -half], [half, -half], [-half, half], [half, half]] as [number, number][]).forEach(([x, z]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(frameThickness * 1.6, frameThickness * 1.9, 0.55, 24), frameMaterial);
      post.position.set(x, -0.275, z);
      post.castShadow = true;
      post.receiveShadow = true;
      scene.add(post);
    });

    const weightMaterial = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.85, emissive: 0xf59e0b, emissiveIntensity: 0.12 });
    const weight = new THREE.Mesh(new THREE.SphereGeometry(0.4, 32, 24), weightMaterial);
    weight.castShadow = true;
    scene.add(weight);

    const halo = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 32), new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
    halo.rotation.x = -Math.PI / 2;
    scene.add(halo);

    const defLineGeo = new THREE.BufferGeometry();
    defLineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const defLine = new THREE.Line(defLineGeo, new THREE.LineDashedMaterial({ color: 0xf59e0b, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.55 }));
    scene.add(defLine);

    const gravityArrow = new ForceArrow(0xef4444, 0xff6b6b);
    scene.add(gravityArrow.group);
    gravityArrow.setVisible(false);

    let elasticArrows: ForceArrow[] = [];
    let lastNumDirections = -1;
    const rebuildElasticArrows = (n: number) => {
      elasticArrows.forEach((a) => { scene.remove(a.group); a.dispose(); });
      elasticArrows = [];
      for (let i = 0; i < n; i++) {
        const arrow = new ForceArrow(0x10b981, 0x6ee7b7);
        scene.add(arrow.group);
        arrow.setVisible(false);
        elasticArrows.push(arrow);
      }
      lastNumDirections = n;
    };
    rebuildElasticArrows(stateRef.current.numDirections);

    let currentDeformation = 0;
    let velocity = 0;
    let targetDeformation = 0;
    let frameId = 0;

    resetViewRef.current = () => {
      const startPos = camera.position.clone();
      const startTarget = controls.target.clone();
      const endPos = new THREE.Vector3(9, 7, 11);
      const endTarget = new THREE.Vector3(0, -0.5, 0);
      const startTime = performance.now();
      const duration = 600;
      const tween = () => {
        const t = Math.min((performance.now() - startTime) / duration, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        camera.position.lerpVectors(startPos, endPos, ease);
        controls.target.lerpVectors(startTarget, endTarget, ease);
        controls.update();
        if (t < 1) requestAnimationFrame(tween);
      };
      tween();
    };

    const onResize = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(wrap);
    onResize();

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const s = stateRef.current;
      if (s.numDirections !== lastNumDirections) rebuildElasticArrows(s.numDirections);

      targetDeformation = s.hasWeight ? Math.min((s.mass * s.gravity) / s.k, MAX_DEFORMATION) : 0;
      const diff = targetDeformation - currentDeformation;
      velocity = (velocity + diff * 0.075) * 0.88;
      currentDeformation += velocity;
      if (Math.abs(diff) < 0.0008 && Math.abs(velocity) < 0.0004) { currentDeformation = targetDeformation; velocity = 0; }

      const w0 = currentDeformation;
      const positions = trampolineGeometry.attributes.position;
      const colors = trampolineGeometry.attributes.color;
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const z = positions.getZ(i);
        const w = -w0 * Math.exp(-(x * x + z * z) / (SIGMA * SIGMA));
        positions.setY(i, w);
        const t = Math.min(Math.abs(w) / 1.5, 1);
        colors.setXYZ(i, 0.10 + (0.05 - 0.10) * t, 0.20 + (0.72 - 0.20) * t, 0.50 + (0.55 - 0.50) * t);
      }
      positions.needsUpdate = true;
      colors.needsUpdate = true;
      trampolineGeometry.computeVertexNormals();

      const Fg = s.mass * s.gravity;
      const bodyCompression = s.hasWeight ? Math.min(Fg / s.kBody, 1.5) : 0;
      const bodyScaleY = Math.max(0.2, 1 - bodyCompression / 0.8);
      const bodyScaleXZ = 1 / Math.sqrt(bodyScaleY);
      weight.scale.set(bodyScaleXZ, bodyScaleY, bodyScaleXZ);
      weight.position.set(0, -w0 + 0.4 * bodyScaleY, 0);
      weight.visible = s.hasWeight;

      if (s.hasWeight && w0 > 0.005) {
        halo.position.set(0, -w0 + 0.01, 0);
        (halo.material as THREE.MeshBasicMaterial).opacity = 0.25 * Math.min(w0 / 1.5, 1);
        halo.visible = true;
        const lp = defLineGeo.attributes.position;
        lp.setXYZ(0, 0, 0, 0);
        lp.setXYZ(1, 0, -w0, 0);
        lp.needsUpdate = true;
        defLine.computeLineDistances();
        defLine.visible = true;
      } else {
        halo.visible = false;
        defLine.visible = false;
      }

      const slope = w0 / SIGMA;
      const alpha = Math.atan(slope);
      const sinAlpha = Math.max(Math.sin(alpha), 0.001);
      const N = s.numDirections;
      const F_el = s.hasWeight ? Fg / (N * sinAlpha) : 0;

      if (s.hasWeight && w0 > 0.01) {
        const contactY = -w0;
        gravityArrow.setPosition(new THREE.Vector3(0, contactY, 0));
        gravityArrow.setDirection(new THREE.Vector3(0, -1, 0));
        gravityArrow.setLength(forceToLength(Fg));
        gravityArrow.setVisible(true);
        const elLen = forceToLength(F_el);
        for (let i = 0; i < N; i++) {
          const theta = (i / N) * Math.PI * 2;
          const dir = new THREE.Vector3(Math.cos(theta) * Math.cos(alpha), Math.sin(alpha), Math.sin(theta) * Math.cos(alpha));
          elasticArrows[i].setPosition(new THREE.Vector3(0, contactY, 0));
          elasticArrows[i].setDirection(dir);
          elasticArrows[i].setLength(elLen);
          elasticArrows[i].setVisible(true);
        }
      } else {
        gravityArrow.setVisible(false);
        elasticArrows.forEach((a) => a.setVisible(false));
      }

      let status = "Equilibrio raggiunto";
      if (!s.hasWeight) status = "Tappeto a riposo";
      else if (w0 >= MAX_DEFORMATION - 0.01) status = "Deformazione massima raggiunta";
      else if (Math.abs(currentDeformation - targetDeformation) > 0.02) status = "Oscillazione elastica...";

      // aggiorna UI misure ~10 volte/sec
      const now = performance.now();
      if (now - (animate as unknown as { _last?: number })._last! > 90 || !(animate as unknown as { _last?: number })._last) {
        (animate as unknown as { _last?: number })._last = now;
        setMeasures({
          force: Fg,
          deformation: s.hasWeight ? w0 : 0,
          compression: s.hasWeight ? bodyCompression : 0,
          elastic: F_el,
          angle: s.hasWeight ? (alpha * 180) / Math.PI : 0,
          status,
        });
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      ro.disconnect();
      rebuildElasticArrows(0);
      gravityArrow.dispose();
      trampolineGeometry.dispose();
      trampolineMaterial.dispose();
      wireMaterial.dispose();
      weight.geometry.dispose();
      weightMaterial.dispose();
      (halo.geometry as THREE.BufferGeometry).dispose();
      (halo.material as THREE.Material).dispose();
      defLineGeo.dispose();
      (defLine.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, []);

  const reset = () => {
    setHasWeight(true);
    setMass(5);
    setGravity(9.81);
    setK(50);
    setKBody(200);
    setNumDirections(8);
  };

  return (
    <main className="relative min-h-screen overflow-hidden text-foreground">
      <div className="lab-grid" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8">
        {/* header */}
        <header className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="eyebrow">Laboratorio interattivo · fisica dei corpi elastici</span>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl lg:text-[42px] lg:leading-[1.05]">
              Tensione <span className="gradient-text">superficiale</span>
            </h1>
            <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
              Un peso deforma un tappeto elastico: la <b className="font-semibold text-foreground">forza peso</b>{" "}
              (P = mg) viene bilanciata dalla <b className="font-semibold text-foreground">tensione superficiale</b>{" "}
              del tappeto, distribuita lungo le direzioni radiali. Modifica massa, gravità e rigidità per vedere
              come cambiano deformazione e forze.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2.5 rounded-full border border-border/70 bg-secondary/40 px-3.5 py-2 backdrop-blur">
              <span className={`dot ${measures.status === "Tappeto a riposo" ? "bg-slate-500" : "dot-mint pulse-live"}`} aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {measures.status}
              </span>
            </div>
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* controlli */}
          <aside className="lab-card p-5 sm:p-6" aria-label="Controlli">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight">Configurazione</h2>
                <p className="mt-1 text-[11.5px] text-muted-foreground">Regola i parametri: la simulazione reagisce in tempo reale.</p>
              </div>
              <button type="button" onClick={reset} className="btn-ghost-lab px-3 py-1.5 text-[11px] font-semibold">Reset</button>
            </div>

            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <label className="text-[12px] font-semibold text-foreground/90">Peso sul tappeto</label>
                  <p className="mt-0.5 text-[10px] text-muted-foreground/70">Mostra o rimuovi la massa</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hasWeight}
                  onClick={() => setHasWeight((v) => !v)}
                  className={`relative h-6 w-11 rounded-full border transition ${hasWeight ? "border-amber-400/60 bg-amber-400/30" : "border-border bg-secondary/60"}`}
                >
                  <span className={`absolute top-0.5 left-0.5 h-4.5 w-4.5 rounded-full bg-white transition ${hasWeight ? "translate-x-5" : "translate-x-0"}`} style={{ width: 18, height: 18 }} />
                </button>
              </div>

              <ControlSlider label="Massa del peso" unit="kg" value={mass} min={0.5} max={20} step={0.1} decimals={1} accent="amber" onChange={setMass} />
              <ControlSlider label="Accelerazione di gravità" hint="g" unit="m/s²" value={gravity} min={0.5} max={25} step={0.01} decimals={2} accent="violet" onChange={setGravity} />

              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Preset gravità</p>
                <div className="flex flex-wrap gap-2">
                  {GRAVITY_PRESETS.map((p) => (
                    <button key={p.label} type="button" className="btn-preset" data-active={Math.abs(gravity - p.g) < 0.01} onClick={() => setGravity(p.g)}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hairline" />
              <ControlSlider label="Tensione superficiale tappeto" hint="Rigidezza" unit="N/m" value={k} min={5} max={200} step={1} decimals={0} accent="mint" onChange={setK} />
              <ControlSlider label="Tensione superficiale corpo" hint="Rigidità corpo" unit="N/m" value={kBody} min={10} max={1000} step={1} decimals={0} accent="pink" onChange={setKBody} />
              <ControlSlider label="Numero direzioni" hint="Frecce elastiche" value={numDirections} min={4} max={16} step={1} decimals={0} accent="cyan" onChange={(v) => setNumDirections(Math.round(v))} />
            </div>
          </aside>

          {/* viewport + misure */}
          <div className="flex flex-col gap-4">
            <section className="lab-card p-3 sm:p-4" aria-label="Simulazione 3D">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#fca5a5]">
                    <span className="dot" style={{ background: "#ef4444", boxShadow: "0 0 10px rgba(239,68,68,.8)" }} /> Forza peso
                  </span>
                  <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#6ee7b7]">
                    <span className="dot dot-mint" /> Forze elastiche
                  </span>
                </div>
                <button type="button" onClick={() => resetViewRef.current()} className="btn-ghost-lab px-4 py-2 text-[12px] font-semibold">
                  Reset vista
                </button>
              </div>

              <div ref={wrapRef} className="canvas-frame" style={{ height: "min(62vh, 620px)", minHeight: 380 }}>
                <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1 text-[11px] text-muted-foreground">
                <span>Trascina per ruotare · Scroll per zoom</span>
                <span className="mono-num">P = m · g = {measures.force.toFixed(2)} N</span>
              </div>
            </section>

            <section className="lab-card p-5 sm:p-6" aria-label="Misure in tempo reale">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[15px] font-semibold tracking-tight">Misure in tempo reale</h2>
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">derivate</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                <Readout label="Forza peso (P=mg)" value={measures.force.toFixed(2)} unit="N" tone="pink" />
                <Readout label="Deformazione Δy" value={measures.deformation.toFixed(2)} unit="m" tone="amber" />
                <Readout label="Compressione corpo" value={measures.compression.toFixed(2)} unit="m" tone="violet" />
                <Readout label="F. elastica / dir." value={measures.elastic.toFixed(2)} unit="N" tone="mint" />
                <Readout label="Inclinazione" value={measures.angle.toFixed(1)} unit="°" tone="cyan" />
              </div>
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3 text-[11.5px] leading-relaxed text-amber-100/85">
                <svg className="mt-0.5 size-3.5 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" strokeLinecap="round" /></svg>
                <span><b className="text-amber-200">Equilibrio:</b> il peso deforma il tappeto finché la somma verticale delle forze elastiche (tensione superficiale) bilancia P = m·g. Più la tensione <i>k</i> è alta, minore è la deformazione.</span>
              </div>
            </section>
          </div>
        </div>

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 px-1 text-[10.5px] text-muted-foreground/70">
          <span>Simulatore didattico · tensione superficiale · equilibrio di forze</span>
          <span className="mono-num">modello: Δy ≈ m·g/k</span>
        </footer>
      </div>
    </main>
  );
}

/* -------------------------------------------------------------------------- */
/*  Controlli UI                                                               */
/* -------------------------------------------------------------------------- */

function ControlSlider({ label, hint, unit, value, min, max, step, decimals = 0, accent, onChange }: {
  label: string; hint?: string; unit?: string; value: number; min: number; max: number; step: number; decimals?: number;
  accent: "cyan" | "violet" | "pink" | "mint" | "amber"; onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-[12px] font-semibold text-foreground/90">{label}</label>
        <span className="mono-num whitespace-nowrap rounded-md border border-border/60 bg-secondary/50 px-2 py-0.5 text-[11.5px] font-semibold text-foreground">
          {decimals > 0 ? value.toFixed(decimals) : value}{unit ? ` ${unit}` : ""}
        </span>
      </div>
      <Slider data-accent={accent} value={[value]} min={min} max={max} step={step} onValueChange={(arr) => { if (arr[0] !== undefined) onChange(arr[0]); }} aria-label={label} />
      <div className="flex justify-between text-[10px] text-muted-foreground/70">
        <span>{hint}</span><span className="mono-num">{min}</span><span className="mono-num">{max}</span>
      </div>
    </div>
  );
}

function Readout({ label, value, unit, tone }: { label: string; value: string; unit?: string; tone: "cyan" | "violet" | "pink" | "mint" | "amber"; }) {
  const color = { cyan: "text-[#7dd3fc]", violet: "text-[#c4b5fd]", pink: "text-[#f9a8d4]", mint: "text-[#6ee7b7]", amber: "text-[#fcd34d]" }[tone];
  return (
    <div className="readout">
      <div className="truncate text-[10.5px] text-muted-foreground">{label}</div>
      <div className={`mono-num mt-1 text-[17px] font-semibold ${color}`}>
        {value}{unit && <span className="ml-1 text-[10px] font-normal text-muted-foreground">{unit}</span>}
      </div>
    </div>
  );
}
