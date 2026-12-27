import * as T from "three";
import {
  CORE,
  wrap,
  STEP,
  TAU,
  rotation,
  type Cue,
  type Deck,
  type Run,
} from "./engine";

export function makeScene(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  const maxRatio = Math.min(devicePixelRatio, 1.6);
  renderer.setPixelRatio(maxRatio);
  let frames = 0,
    elapsed = 0;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(44, 1, 0.1, 125);
  scene.background = new T.Color(0x061632);
  scene.fog = new T.FogExp2(0x163b70, 0.033);
  const assets = new Set<{ dispose: () => void }>();
  function keep<A extends { dispose: () => void }>(a: A) {
    assets.add(a);
    return a;
  }
  const basic = (color: number) => keep(new T.MeshBasicMaterial({ color }));
  const steel = (color: number) =>
    keep(
      new T.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.36 }),
    );
  const cyan = basic(0x45faff),
    white = basic(0xf2ffff),
    navy = steel(0x102c53),
    ice = steel(0xddecff),
    red = basic(0xff3428),
    gold = basic(0xffcf46),
    purple = basic(0xeb79ff);
  const box = keep(new T.BoxGeometry()),
    sphere = keep(new T.SphereGeometry(1, 32, 24));
  function mesh(
    g: T.BufferGeometry,
    m: T.Material,
    parent: T.Object3D = scene,
  ) {
    const obj = new T.Mesh(g, m);
    parent.add(obj);
    return obj;
  }
  function band(
    radius: number,
    size: number,
    m: T.Material,
    parent: T.Object3D = scene,
  ) {
    const o = mesh(keep(new T.TorusGeometry(radius, size, 6, 64)), m, parent);
    o.rotation.x = Math.PI / 2;
    return o;
  }
  const map = document.createElement("canvas");
  map.width = map.height = 128;
  const ctx = map.getContext("2d")!,
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "white");
  grad.addColorStop(0.26, "#ffffff70");
  grad.addColorStop(1, "#ffffff00");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const texture = keep(new T.CanvasTexture(map));
  function glow(
    parent: T.Object3D,
    color: number,
    size: number,
    opacity: number,
  ) {
    const mat = keep(
      new T.SpriteMaterial({
        map: texture,
        color,
        opacity,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    const o = new T.Sprite(mat);
    o.scale.setScalar(size);
    parent.add(o);
    return o;
  }
  scene.add(new T.HemisphereLight(0xe6faff, 0x316ce0, 1.75));
  const sun = new T.DirectionalLight(0xfff6f2, 2.1);
  sun.position.set(-6, 12, 7);
  scene.add(sun);
  const light = new T.PointLight(0x00ccff, 3, 7);
  scene.add(light);
  const shaft = new T.Group();
  scene.add(shaft);
  mesh(keep(new T.CylinderGeometry(0.89, 0.89, 52, 48)), navy, shaft);
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12,
      o = mesh(box, i % 3 ? ice : cyan, shaft);
    o.scale.set(0.034, 52, 0.04);
    o.position.set(0.89 * Math.sin(a), 0, 0.89 * Math.cos(a));
    o.rotation.y = a;
  }
  const collars = Array.from({ length: 9 }, () => {
    const rim = band(0.91, 0.045, cyan, shaft);
    const twin = mesh(rim.geometry, cyan, rim);
    twin.position.z = 0.17;
    return rim;
  });
  const city = new T.Group();
  scene.add(city);
  const buildings = new T.InstancedMesh(box, navy, 110),
    windows = new T.InstancedMesh(box, cyan, 330);
  keep(buildings);
  keep(windows);
  city.add(buildings, windows);
  const dummy = new T.Object3D();
  for (let i = 0; i < 110; i++) {
    const a = i * 2.4,
      r = 10 + ((i * 17) % 30),
      x = r * Math.cos(a),
      z = r * Math.sin(a),
      h = ((i * 13) % 21) + 6;
    dummy.position.set(x, -27, z);
    dummy.scale.set(1.7, h, 1.7);
    dummy.updateMatrix();
    buildings.setMatrixAt(i, dummy.matrix);
    for (let j = 0; j < 3; j++) {
      dummy.position.set(x, -27 + h / 2 - 0.3 - j * 0.48, z);
      dummy.scale.set(1.73, 0.075, 1.73);
      dummy.updateMatrix();
      windows.setMatrixAt(i * 3 + j, dummy.matrix);
    }
  }
  const clouds = Array.from({ length: 38 }, (_, i) => {
    const o = glow(scene, 0x71baff, 18, 0.28);
    o.scale.y = 5 + (i % 6);
    o.position.set(((i * 19) % 66) - 33, -5 - ((i * 7) % 18), (-i * 13) % 30);
    return o;
  });
  const stars = keep(new T.BufferGeometry());
  stars.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      Array.from({ length: 1500 }, () => Math.random() * 44 - 22),
      3,
    ),
  );
  const dust = new T.Points(
    stars,
    keep(new T.PointsMaterial({ color: 0xb5efff, size: 0.055 })),
  );
  scene.add(dust);
  // Cache beveled annular sectors by width, shared across recycled decks.
  const sectors = new Map<string, T.BufferGeometry>();
  function sector(from: number, to: number, width: number, depth: number) {
    const key = [from, to, width, depth].join();
    if (!sectors.has(key)) {
      const shape = new T.Shape(),
        a = from - Math.PI / 2,
        b = to - Math.PI / 2;
      shape.absarc(0, 0, 3.18, a, b, false);
      shape.absarc(0, 0, 3.18 - width, b, a, true);
      shape.closePath();
      const geo = keep(
        new T.ExtrudeGeometry(shape, {
          depth,
          bevelEnabled: false,
          curveSegments: 40,
        }),
      );
      geo.rotateX(-Math.PI / 2);
      sectors.set(key, geo);
    }
    return sectors.get(key)!;
  }
  const inset = basic(0x34628c);
  const visible = new Map<Deck, T.Group>();
  const haloGeo = keep(new T.TorusGeometry(0.46, 0.065, 8, 32));
  function platform(p: Deck) {
    const root = new T.Group();
    scene.add(root);
    visible.set(p, root);
    const l = p.width / 2,
      r = TAU - l,
      start = 1.95 - p.danger / 2,
      stop = 1.95 + p.danger / 2;
    for (const [a, b, bad] of p.danger
      ? [
          [l, start, 0],
          [start, stop, 1],
          [stop, r, 0],
        ]
      : [[l, r, 0]]) {
      const face = mesh(sector(a, b, 2.26, 0.26), bad ? red : ice, root);
      face.position.y = -0.26;
      face.name = bad ? "danger" : "face";
      const rim = mesh(sector(a, b, 0.18, 0.01), bad ? red : inset, root);
      rim.position.y = 0.008;
      mesh(sector(a, b, 0.08, 0.02), bad ? gold : cyan, root);
      mesh(sector(a, b, 2.26, 0.075), bad ? red : cyan, root).position.y =
        -0.27;
      mesh(sector(a, b, 2.26, 0.13), navy, root).position.y = -0.4;
      if (bad)
        for (let angle = a + 0.09; angle < b - 0.06; angle += 0.19) {
          const stripe = mesh(box, gold, root);
          stripe.position.set(
            2.69 * Math.sin(angle),
            0.025,
            2.69 * Math.cos(angle),
          );
          stripe.scale.set(0.08, 0.02, 0.58);
          stripe.rotation.y = angle + 0.4;
        }
    }
    // Radial panel seams and runway lights outline the drop.
    const marks = new T.InstancedMesh(box, inset, 24);
    let n = 0;
    for (let a = l + 0.18; a < r - 0.08; a += 0.29) {
      if (p.danger && Math.abs(a - 1.95) < p.danger / 2 + 0.05) continue;
      dummy.position.set(2.79 * Math.sin(a), 0.016, 2.79 * Math.cos(a));
      dummy.rotation.y = a;
      dummy.scale.set(0.038, 0.015, n % 3 === 0 ? 0.55 : 0.19);
      dummy.updateMatrix();
      marks.setMatrixAt(n++, dummy.matrix);
    }
    marks.count = n;
    root.add(marks);
    for (const angle of [l, r]) {
      const edge = mesh(box, p.unstable ? purple : cyan, root);
      edge.position.set(2.06 * Math.sin(angle), 0.025, 2.06 * Math.cos(angle));
      edge.scale.set(0.07, 0.03, 2.22);
      edge.rotation.y = angle;
    }
    if (p.item) {
      const item = mesh(haloGeo, p.item === "ring" ? gold : purple, root);
      item.position.set(0, -STEP / 2, 2.33);
      item.name = "item";
      item.rotation.x = Math.PI / 2;
      if (p.item === "shield") {
        const gem = mesh(shieldGeo, purple, item);
        gem.scale.setScalar(0.32);
      }
    }
    return root;
  }
  const shieldGeo = keep(new T.OctahedronGeometry());
  const orbMaterial = keep(
    new T.ShaderMaterial({
      vertexShader: `varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 n;void main(){
 float z=abs(normalize(n).z);
 vec3 c=mix(vec3(.01,.14,.95),vec3(.05,.93,1.),smoothstep(.25,.86,z));
 c+=vec3(.86)*smoothstep(.84,.99,z)+vec3(.2,.85,1.)*(1.-smoothstep(.12,.38,z));
 gl_FragColor=vec4(c,1.);
 }`,
    }),
  );
  const ball = mesh(sphere, orbMaterial),
    halo = glow(ball, 0x00eaff, 6, 0.55);
  const shield = mesh(
    sphere,
    keep(
      new T.MeshBasicMaterial({
        color: 0xc879ff,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
      }),
    ),
  );
  shield.scale.setScalar(0.5);
  const shadow = mesh(
    sphere,
    keep(
      new T.MeshBasicMaterial({
        color: 0x00172e,
        transparent: true,
        opacity: 0.4,
      }),
    ),
  );
  const trail = Array.from({ length: 9 }, () => mesh(sphere, cyan));
  const core = new T.Group();
  scene.add(core);
  mesh(sphere, white, core).scale.setScalar(1.65);
  glow(core, 0x00eeff, 15, 1);
  for (let i = 0; i < 6; i++) {
    const ring = band(1.9 + i * 0.34, 0.06, i % 2 ? cyan : gold, core);
    ring.rotation.z = i * 0.32;
  }
  const debris = Array.from({ length: 64 }, () => ({
    obj: mesh(box, cyan),
    v: new T.Vector3(),
    life: 0,
    size: 0,
  }));
  let cursor = 0,
    focus = 0,
    shake = 0,
    squash = 0,
    phase = 0,
    ending = 0,
    previous: Run | undefined;
  function effect(c: Cue) {
    const large = ["fatal", "win", "break", "burst"].includes(c);
    if (c === "bounce" || c === "block") squash = 1;
    if (large) shake = 0.12;
    if (c === "pass" || c === "tick") return;
    for (let i = 0; i < (large ? 24 : 7); i++) {
      const f = debris[cursor++ % debris.length],
        a = i * 2.4;
      f.obj.material =
        c === "fatal"
          ? red
          : c === "ring" || c === "win"
            ? gold
            : c === "break"
              ? ice
              : cyan;
      f.obj.position.copy(ball.position);
      if (c === "break")
        f.obj.position.set(2 * Math.sin(a), ball.position.y, 2 * Math.cos(a));
      f.v.set(Math.sin(a) * 4, 1 + Math.random() * 5, Math.cos(a) * 4);
      f.life = 0.55 + Math.random() * 0.35;
      f.size = c === "break" ? 0.38 : 0.085;
    }
  }
  function draw(s: Run, dt: number, menu: boolean) {
    if (previous !== s) {
      focus = Math.max(0, s.depth);
      ending = shake = squash = 0;
      previous = s;
      debris.forEach((f) => (f.life = 0));
    }
    phase += dt;
    if (s.end) ending += dt;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    // Lower the pixel budget on slower GPUs without changing the physics clock.
    elapsed += dt;
    if (++frames === 60) {
      const ratio = renderer.getPixelRatio();
      if (elapsed > 1.38 && ratio > 0.8)
        renderer.setPixelRatio(Math.max(0.8, ratio - 0.2));
      else if (elapsed < 1.04 && ratio < maxRatio)
        renderer.setPixelRatio(Math.min(maxRatio, ratio + 0.1));
      frames = elapsed = 0;
    }
    if (
      canvas.width !== Math.floor(w * renderer.getPixelRatio()) ||
      canvas.height !== Math.floor(h * renderer.getPixelRatio())
    )
      renderer.setSize(w, h, false);
    const target = Math.max(0, Math.min(s.depth + 0.5, s.cleared * STEP));
    const lastFocus = focus;
    focus += (target - focus) * (1 - Math.exp(-dt * 16));
    focus = Math.max(focus, s.depth - 1.5);
    const y = focus - s.depth + 0.322;
    const wide = menu && w > 760;
    camera.aspect = w / h;
    camera.fov += ((s.burst ? 52 : 44) - camera.fov) * (1 - Math.exp(-dt * 6));
    camera.setViewOffset(
      w,
      h,
      wide ? -w * 0.19 : 0,
      menu && w <= 760 ? h * 0.24 : 0,
      w,
      h,
    );
    const distance = Math.max(1, 0.71 / camera.aspect);
    const zoom = s.end === "win" ? Math.min(1, ending) * 0.32 : 0;
    camera.position.set(
      Math.sin(phase * 111) * shake,
      6.3 * distance,
      10.7 * distance * (1 - zoom),
    );
    camera.lookAt(0, -0.72, 0);
    camera.updateProjectionMatrix();
    shake *= Math.exp(-dt * 10);
    squash *= Math.exp(-dt * 14);
    shaft.rotation.y = s.angle;
    collars.forEach((o, i) => (o.position.y = (focus % STEP) + (3 - i) * STEP));
    dust.position.y = focus % 20;
    city.rotation.y = s.angle * 0.045;
    clouds.forEach(
      (o, i) => (o.position.x += Math.sin(phase * 0.14 + i) * dt * 0.36),
    );
    for (const [p, g] of visible)
      if (!s.decks.includes(p) && p !== s.pickup) {
        g.children.forEach((o) => {
          if (o instanceof T.InstancedMesh) o.dispose();
        });
        scene.remove(g);
        visible.delete(p);
      }
    for (const p of s.decks) if (!visible.has(p)) platform(p);
    for (const [p, g] of visible) {
      g.position.y = focus - p.index * STEP;
      g.rotation.y = rotation(s, p);
      for (const o of g.children) {
        o.visible =
          o.name === "item" ||
          (p !== s.pickup && (!p.expires || s.tick < p.expires));
        if (o.name === "face" && p.unstable)
          (o as T.Mesh).material =
            p.expires && Math.sin(phase * 30) > 0 ? gold : unstable;
      }
    }
    ball.position.set(0, y, 2.33);
    ball.scale.set(
      0.32 + squash * 0.09,
      0.32 - squash * 0.12 + Math.max(0, s.velocity - 10) * 0.004,
      0.32,
    );
    ball.visible = s.end !== "fatal";
    halo.scale.setScalar(s.burst ? 10 : 6);
    halo.material.color.setHex(s.burst ? 0xffaf23 : 0x00eaff);
    shield.position.copy(ball.position);
    shield.visible = s.shield;
    shield.rotation.y = phase;
    light.position.copy(ball.position);
    light.position.y += 0.55;
    shadow.visible =
      !!s.decks.length &&
      Math.abs(wrap(rotation(s, s.decks[0]))) > s.decks[0].width / 2 &&
      Math.abs(s.depth - s.cleared * STEP) < 1.7;
    shadow.position.set(0, focus - s.cleared * STEP + 0.034, 2.33);
    shadow.scale.set(0.36, 0.013, 0.36);
    trail.forEach((o, i) => {
      o.visible = s.velocity > 10 && !s.end;
      o.position.set(0, y + (i + 1) * 0.19, 2.33);
      o.scale.setScalar((9 - i) * 0.025);
    });
    core.visible = s.mode !== "endless" && s.cleared >= CORE - 4;
    core.position.y = focus - CORE * STEP;
    core.rotation.y = phase * 2;
    core.scale.setScalar(1 + zoom * 3);
    for (const f of debris) {
      f.life -= dt;
      f.obj.visible = f.life > 0;
      if (!f.obj.visible) continue;
      f.obj.position.y += focus - lastFocus;
      f.obj.position.addScaledVector(f.v, dt);
      f.v.y -= 13 * dt;
      f.obj.rotation.x += dt * 5;
      f.obj.rotation.z += dt * 4;
      f.obj.scale.setScalar(f.size * Math.min(1, f.life * 4));
    }
    renderer.render(scene, camera);
  }
  const unstable = steel(0xcf91ff);
  return {
    draw,
    effect,
    dispose() {
      visible.forEach((g) =>
        g.children.forEach((o) => {
          if (o instanceof T.InstancedMesh) o.dispose();
        }),
      );
      assets.forEach((a) => a.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
