import { makeWedge } from "./wedge";
import * as T from "three";
import {
  UNIT,
  surface,
  BALL_RADIUS,
  TRACK_RADIUS,
  segmentAt,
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
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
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
    red = keep(
      new T.MeshStandardMaterial({
        color: 0xff2038,
        emissive: 0xe80c28,
        emissiveIntensity: 0.55,
        roughness: 0.38,
      }),
    ),
    gold = keep(
      new T.MeshStandardMaterial({
        color: 0xffc02e,
        emissive: 0xc77a00,
        emissiveIntensity: 0.4,
        roughness: 0.3,
        metalness: 0.3,
      }),
    );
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
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.025;
  Object.assign(sun.shadow.camera, {
    left: -6,
    right: 6,
    top: 7,
    bottom: -13,
    near: 1,
    far: 38,
  });
  scene.add(sun);
  keep(sun.shadow);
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
  // One cached wedge for each integral arc length, rotated by its collision start.
  const sectors = new Map<number, T.BufferGeometry>();
  function wedge(span: number) {
    const units = Math.round(span / UNIT);
    let geo = sectors.get(units);
    if (!geo) {
      geo = keep(makeWedge(units));
      sectors.set(units, geo);
    }
    return geo;
  }
  const palette = [
    [0xffbaa2, 0x68478e, 0x825aff, 0x366de4, 0x5bd6f5],
    [0xd8fcff, 0x548cd3, 0xa2edff, 0x518ff0, 0x7374e7],
    [0x81dafa, 0x40679a, 0xf6ffff, 0x4da7ff, 0x43dbd0],
    [0x462775, 0x070e2c, 0x9564f1, 0x5c72fc, 0x47cdea],
    [0x173a6b, 0x031426, 0x2763f4, 0x48bcff, 0x6357ca],
  ].map((row) => row.map((hex) => new T.Color(hex)));
  const safe = palette[0].slice(2).map((color) => steel(color.getHex()));
  // Fine grain keeps the enamel from looking like flat plastic up close.
  const grain = document.createElement("canvas");
  grain.width = grain.height = 128;
  const pen = grain.getContext("2d")!,
    pixels = pen.createImageData(128, 128);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data.fill(150 + Math.random() * 105, i, i + 3);
    pixels.data[i + 3] = 255;
  }
  pen.putImageData(pixels, 0, 0);
  const rough = keep(new T.CanvasTexture(grain));
  rough.wrapS = rough.wrapT = T.RepeatWrapping;
  for (const m of [...safe, red, gold]) {
    m.roughnessMap = m.bumpMap = rough;
    m.bumpScale = 0.35;
  }
  const sky = keep(
    new T.ShaderMaterial({
      uniforms: {
        topColor: { value: palette[0][0].clone() },
        lowColor: { value: palette[0][1].clone() },
      },
      depthWrite: false,
      depthTest: false,
      vertexShader:
        "varying vec2 v; void main(){ v=uv;gl_Position=vec4(position.xy,1.,1.);}",
      fragmentShader: `varying vec2 v;uniform vec3 topColor,lowColor;
   void main(){gl_FragColor=vec4(mix(lowColor,topColor,smoothstep(0.,1.,v.y)),1.);
   #include <colorspace_fragment>
   }`,
    }),
  );
  const skyPlane = mesh(keep(new T.PlaneGeometry(2, 2)), sky);
  skyPlane.frustumCulled = false;
  skyPlane.renderOrder = -100;
  const tint = basic(0x16dcff);
  const visible = new Map<Deck, { root: T.Group; age: number }>(),
    pool: T.Group[] = [];
  const PIECES = 12,
    SHATTER = 0.3;
  const haloGeo = keep(new T.TorusGeometry(0.46, 0.065, 8, 32));
  const warning = basic(0x520e2a);
  const proxy = new T.Object3D();
  const solids = (p: Deck) => p.segments.filter((a) => a.kind !== "gap");
  function platform(p: Deck) {
    const root = pool.pop() ?? new T.Group();
    if (!root.children.length) {
      for (let i = 0; i < PIECES; i++) {
        const o = mesh(box, ice, root);
        o.castShadow = o.receiveShadow = true;
      }
      const stripes = keep(new T.InstancedMesh(box, warning, 48));
      stripes.frustumCulled = false;
      root.add(stripes);
      const ring = mesh(haloGeo, gold, root);
      ring.position.set(0, -STEP / 2, TRACK_RADIUS);
      ring.rotation.x = Math.PI / 2;
    }
    const stripes = root.children[PIECES] as T.InstancedMesh;
    let count = 0;
    for (let i = 0; i < PIECES; i++) root.children[i].visible = false;
    solids(p).forEach((seg, i) => {
      const o = root.children[i] as T.Mesh;
      o.visible = true;
      o.position.set(0, 0, 0);
      o.scale.setScalar(1);
      o.geometry = wedge(seg.end - seg.start);
      o.rotation.y = seg.start;
      o.material =
        seg.kind === "danger"
          ? red
          : seg.kind === "gold"
            ? gold
            : safe[seg.color];
      if (seg.kind === "danger") {
        for (let a = seg.start + 0.095; a < seg.end - 0.06; a += 0.135) {
          proxy.position.set(2.2 * Math.sin(a), 0.007, 2.2 * Math.cos(a));
          proxy.rotation.y = a + 0.16;
          proxy.scale.set(0.099, 0.009, 1.04);
          proxy.updateMatrix();
          stripes.setMatrixAt(count++, proxy.matrix);
        }
      }
    });
    stripes.count = count;
    stripes.instanceMatrix.needsUpdate = true;
    scene.add(root);
    visible.set(p, { root, age: 0 });
  }
  const paint = new T.Shape();
  for (let i = 0; i <= 48; i++) {
    const a = (i * TAU) / 48,
      r = 0.7 + 0.17 * Math.sin(7 * a) + 0.13 * Math.cos(11 * a);
    if (i === 0) paint.moveTo(r, 0);
    else paint.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  const splashShape = keep(new T.ShapeGeometry(paint));
  splashShape.rotateX(-Math.PI / 2);
  const stains = Array.from({ length: 6 }, () => {
    const mat = keep(
      new T.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    const obj = mesh(splashShape, mat);
    obj.visible = false;
    return { obj, mat, deck: null as Deck | null, angle: 0, life: 0 };
  });
  let stain = 0;
  function splash(s: Run) {
    const p = s.decks[0],
      angle = rotation(s, p),
      seg = segmentAt(angle, p);
    if (seg.kind === "danger" || seg.kind === "gap") return;
    const a = ((-angle % TAU) + TAU) % TAU;
    const f = stains[stain++ % stains.length];
    f.deck = p;
    f.angle = a;
    f.life = 2.4;
    f.mat.color.copy(tint.color);
    f.obj.scale.setScalar(
      Math.max(0, Math.min(0.39, (a - seg.start) * 2, (seg.end - a) * 2)),
    );
  }
  const ball = mesh(
    sphere,
    keep(
      new T.MeshPhysicalMaterial({
        color: 0x18eaff,
        roughness: 0.15,
        metalness: 0.19,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        emissiveIntensity: 0.22,
      }),
    ),
  );
  const halo = glow(ball, 0x00eaff, 5, 0.42);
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
  const streaks = Array.from({ length: 18 }, (_, i) => {
    const o = mesh(box, i % 2 ? white : tint);
    const a = i * 2.4;
    o.position.set(Math.sin(a) * 3.8, 0, Math.cos(a) * 3.8);
    o.scale.set(0.012, 0.32 + (i % 5) * 0.12, 0.012);
    return o;
  });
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
    previous: Run | undefined;
  function effect(c: Cue, s: Run) {
    if (c === "bounce") splash(s);
    const large = c === "fatal" || c === "combo";
    if (c === "bounce") squash = 1;
    if (large) shake = 0.12;
    if (c === "pass" && s.combo < 2) return;
    for (let i = 0; i < (c === "fatal" ? 44 : large ? 24 : 7); i++) {
      const f = debris[cursor++ % debris.length],
        a = i * 2.4;
      f.obj.material =
        c === "fatal" ? red : c === "ring" || c === "coin" ? gold : cyan;
      f.obj.position.set(
        0,
        c === "fatal" ? focus - s.depth + BALL_RADIUS : ball.position.y,
        TRACK_RADIUS,
      );
      f.v.set(Math.sin(a) * 4, 1 + Math.random() * 5, Math.cos(a) * 4);
      f.life = 0.55 + Math.random() * 0.35;
      f.size = c === "fatal" ? 0.15 : 0.085;
    }
  }
  function draw(
    s: Run,
    dt: number,
    menu: boolean,
    skin = "#15edff",
    theme = -1,
  ) {
    if (previous !== s) {
      focus = Math.max(0, s.depth);
      shake = squash = 0;
      previous = s;
      debris.forEach((f) => (f.life = 0));
      for (const [p, v] of visible)
        if (!s.decks.includes(p)) {
          scene.remove(v.root);
          pool.push(v.root);
          visible.delete(p);
        }
    }
    const environment = theme < 0 ? Math.floor(s.cleared / 10) % 5 : theme,
      colors = palette[environment],
      blend = 1 - Math.exp(-dt * 2.5);
    safe.forEach((m, i) => m.color.lerp(colors[i + 2], blend));
    sky.uniforms.topColor.value.lerp(colors[0], blend);
    sky.uniforms.lowColor.value.lerp(colors[1], blend);
    scene.fog!.color.copy(sky.uniforms.lowColor.value);
    tint.color.set(skin);
    (ball.material as T.MeshPhysicalMaterial).color.copy(tint.color);
    (ball.material as T.MeshPhysicalMaterial).emissive.copy(tint.color);
    phase += dt;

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
    const y = focus - s.depth + BALL_RADIUS + 0.002;
    const wide = menu && w > 760;
    camera.aspect = w / h;
    camera.fov +=
      ((s.combo >= 3 ? 48 : 44) - camera.fov) * (1 - Math.exp(-dt * 6));
    camera.setViewOffset(
      w,
      h,
      wide ? -w * 0.19 : 0,
      menu && w <= 760 ? h * 0.24 : 0,
      w,
      h,
    );
    const distance = Math.max(1, 0.71 / camera.aspect);

    camera.position.set(
      Math.sin(phase * 111) * shake,
      6.3 * distance,
      10.7 * distance,
    );
    camera.lookAt(0, -0.72, 0);
    camera.updateProjectionMatrix();
    shake *= Math.exp(-dt * 10);
    squash *= Math.exp(-dt * 14);
    shaft.rotation.y = s.angle;
    collars.forEach((o, i) => (o.position.y = (focus % STEP) + (3 - i) * STEP));
    const snow = environment === 1,
      space = environment === 3;
    dust.material.size +=
      ((snow ? 0.105 : space ? 0.085 : 0.045) - dust.material.size) * blend;
    dust.position.y = Math.sin(phase * 0.3) * 2 + (focus % 20) * 0.08;
    dust.rotation.z += dt * (snow ? 0.08 : 0.014);
    city.position.y +=
      ((space ? -42 : environment === 2 ? 2 : 0) - city.position.y) * blend;
    clouds.forEach(
      (o) =>
        (o.material.opacity +=
          ((space ? 0.05 : environment === 2 ? 0.45 : 0.23) -
            o.material.opacity) *
          blend),
    );

    city.rotation.y = s.angle * 0.045;
    clouds.forEach(
      (o, i) => (o.position.x += Math.sin(phase * 0.14 + i) * dt * 0.36),
    );
    for (const p of s.decks) if (!visible.has(p)) platform(p);
    for (const [p, v] of visible) {
      const g = v.root,
        solid = s.decks.includes(p);
      if (!solid) {
        v.age += dt;
        const stale = p.index >= s.cleared || p.index < s.cleared - 6;
        if (stale || (v.age > SHATTER && p !== s.pickup)) {
          scene.remove(g);
          pool.push(g);
          visible.delete(p);
          continue;
        }
      }
      g.position.y = focus - p.segments[0].y;
      g.rotation.y = rotation(s, p);
      // A cleared deck stops colliding at once, so its pieces burst away.
      const burst = solid ? 0 : Math.min(1, v.age / SHATTER);
      solids(p).forEach((seg, i) => {
        const o = g.children[i] as T.Mesh,
          mid = (seg.start + seg.end) / 2,
          away = 2.4 * burst;
        o.visible = burst < 1;
        o.position.set(
          Math.sin(mid) * away,
          -1.2 * burst * burst,
          Math.cos(mid) * away,
        );
        o.scale.setScalar(1 - burst * 0.85);
        if (seg.kind === "gold" && p.paid) o.material = safe[seg.color];
      });
      g.children[PIECES].visible = solid;
      g.children[PIECES + 1].visible = !!p.item && (solid || p === s.pickup);
    }
    for (const f of stains) {
      f.life -= dt;
      f.obj.visible = f.life > 0 && f.deck === s.decks[0];
      if (f.obj.visible && f.deck) {
        const a = f.angle + rotation(s, f.deck);
        f.obj.position.set(
          TRACK_RADIUS * Math.sin(a),
          focus - f.deck.segments[0].y + 0.012,
          TRACK_RADIUS * Math.cos(a),
        );
        f.obj.rotation.y = a;
        f.mat.opacity = Math.min(0.86, f.life * 1.4);
      }
    }
    ball.position.set(0, y, TRACK_RADIUS);
    ball.scale.set(
      BALL_RADIUS + squash * 0.09,
      BALL_RADIUS - squash * 0.12 + Math.max(0, s.velocity - 10) * 0.004,
      BALL_RADIUS,
    );
    ball.visible = s.end !== "fatal";
    halo.scale.setScalar(s.combo >= 3 ? 6 : 5);
    halo.material.color.copy(tint.color);
    light.position.copy(ball.position);
    light.position.y += 0.55;
    shadow.visible =
      !!s.decks.length &&
      surface(rotation(s, s.decks[0]), s.decks[0]) !== "gap" &&
      Math.abs(s.depth - s.cleared * STEP) < 1.7;
    shadow.position.set(0, focus - s.cleared * STEP + 0.034, TRACK_RADIUS);
    shadow.scale.set(0.36, 0.013, 0.36);
    trail.forEach((o, i) => {
      o.material = tint;
      o.visible = s.velocity > 8 && !s.end;
      o.position.set(0, y + (i + 1) * 0.19, TRACK_RADIUS);
      o.scale.setScalar((9 - i) * (s.combo >= 4 ? 0.029 : 0.024));
    });
    streaks.forEach((o, i) => {
      o.visible = !s.end && s.combo >= 3 && s.velocity > 8;
      o.position.y = ((phase * 14 + i * 2.71) % 14) - 7;
    });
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

  return {
    draw,
    effect,
    dispose() {
      assets.forEach((a) => a.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
