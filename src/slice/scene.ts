import * as T from "three";
import { blade, fruit, box, island, mountain } from "./art";
import {
  type Run,
  type Item,
  TOWER_HEIGHT,
  rushing,
  swing,
  lift,
  GATE,
  LASER,
  BAND,
  zoneLabels,
  zoneColors,
spikeHeight,} from "./engine";
type Fragment = {
  key: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  color: number;
  size: number;
  spin: number;
};
export function scene(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  const world = new T.Scene(),
    camera = new T.PerspectiveCamera(43, 1, 0.1, 105),
    fog = new T.Fog(0xc1edff, 17, 74);
  world.fog = fog;
  const sun = new T.DirectionalLight(0xfff5de, 2.25);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -12,
    right: 12,
    top: 12,
    bottom: -12,
    near: 0.5,
    far: 45,
  });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.018;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  world.add(sun, sun.target, new T.HemisphereLight(0xffffff, 0xc5d8ff, 1.88));
  const geo = new Map<string, T.BufferGeometry>([
    ["box", box()],
    ["cube", new T.BoxGeometry()],
    ["orb", new T.SphereGeometry(0.5, 16, 10)],
    ["island", island()],
    ["hill", new T.SphereGeometry(0.5, 24, 15)],
    ["mountain", mountain()],
    ["spike", new T.ConeGeometry(0.5, 1, 8)],
  ]);
  const mats = new Map<number, T.MeshStandardMaterial>(),
    pool: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
  let used = 0,
    now = 0,
    follow = 0,
    run: Run | undefined,
    quality = 1.6,
    slow = 0;
  function draw(
    key: string,
    color: number,
    x: number,
    y: number,
    z = 0,
    w = 1,
    h = w,
    d = w,
    a = 0,
    shadow = true,
  ) {
    let m = mats.get(color);
    if (!m) {
      m = new T.MeshStandardMaterial({
        color: color || 0xffffff,
        vertexColors: color === 0,
        roughness: 0.45,
        metalness: 0.04,
      });
      mats.set(color, m);
    }
    let o = pool[used++];
    if (!o) {
      o = new T.Mesh(geo.get(key)!, m);
      pool.push(o);
      world.add(o);
    }
    o.geometry = geo.get(key)!;
    o.material = m;
    o.visible = true;
    o.castShadow = shadow;
    o.receiveShadow = shadow;
    o.position.set(x, y, z);
    o.rotation.set(0, 0, a);
    o.scale.set(w, h, d);
    return o;
  }
  const labels = [...zoneLabels, "×5"].map((text) => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const pen = c.getContext("2d")!;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.font = text === "BONUS" ? "900 64px Arial" : "900 85px Arial";
    pen.fillStyle = "white";
    pen.fillText(text, 128, 68);
    const map = new T.CanvasTexture(c);
    const o = new T.Mesh(
      new T.PlaneGeometry(1.85, 0.94),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    );
    o.rotation.y = -Math.PI / 2;
    world.add(o);
    return o;
  });
  const path: T.Vector3[] = [];
  function burst(i: Item) {
    for (let j = 0; j < 70; j++)
      emit({
        key: "box",
        color: zoneColors[j % zoneLabels.length],
        x: i.x,
        y: j < 30 ? ((j % zoneLabels.length) + 0.5) * BAND : i.y,
        z: 0,
        vx: Math.random() * 10 - 5,
        vy: Math.random() * 8,
        vz: Math.random() * 10 - 5,
        life: 1.1,
        size: j < 30 ? 0.28 : 0.11,
        spin: Math.random() * 16 - 8,
      });
  }
  const bits: Fragment[] = [];
  function emit(b: Fragment) {
    if (bits.length >= 120) bits.shift();
    bits.push(b);
  }
  function food(i: Item, side: number) {
    const key = i.kind + i.tier + side;
    if (!geo.has(key)) geo.set(key, fruit(i.kind, i.tier === "golden", side));
    return key;
  }
  function cut(i: Item) {
    if (i.kind !== "coin")
      for (const sign of [-1, 1])
        emit({
          key: food(i, sign),
          color: 0,
          x: i.x,
          y: i.y,
          z: 0,
          vx: 2,
          vy: 4 + Math.random() * 2,
          vz: sign * 3.8,
          spin: sign * 5,
          size: 1,
          life: 0.95,
        });
    const color =
      i.tier === "golden" || i.kind === "coin"
        ? 0xffbb19
        : (
            {
              apple: 0xff203c,
              watermelon: 0xff2043,
              strawberry: 0xff2972,
              orange: 0xff8600,
              jelly: 0xad26ff,
              wood: 0xe7a54b,
              chocolate: 0x8d3611,
              crystal: 0x00ccff,
              soap: 0x69efff,
              cloud: 0xffffff,
            } as Record<string, number>
          )[i.kind] || 0xffdd66;
    for (let j = 0; j < 13; j++)
      emit({
        key: "orb",
        x: i.x,
        y: i.y,
        z: 0,
        vx: Math.random() * 7 - 2,
        vy: Math.random() * 7,
        vz: Math.random() * 9 - 4.5,
        life: 0.56,
        color,
        size: 0.07 + Math.random() * 0.13,
        spin: 0,
      });
  }
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  const knifeMat = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.18,
    roughness: 0.22,
    emissive: 0x008cff,
  });
  function render(s: Run, dt: number, intro: boolean, skin: number) {
    if (run !== s) {
      bits.length = 0;
      path.length = 0;
      follow = 0;
      run = s;
    }
    if (dt > 0.029 && quality > 1 && ++slow > 45) {
      quality = 1;
      resize();
    }
    used = 0;
    now += dt;
    const x = s.x,
      portrait = camera.aspect < 0.95,
      rush = rushing(s);
    fog.color.setHex(s.bonus ? 0x4594ff : rush ? 0x679bff : 0xc1edff);
    sun.position.set(x - 4, 13, 5);
    sun.target.position.set(x + 4, 0, 0);

    follow += ((s.y - 0.45) * 0.55 - follow) * (1 - Math.exp(-dt * 9));
    const aim = portrait ? (intro ? 0.55 : 2.65) : 3.18;
    const back = portrait ? 8.25 : 3.1;
    const distance = portrait ? 5.15 : 9.5;
    camera.position.set(x - back, follow + (portrait ? 5.1 : 4.65), distance);
    // Open the frame slightly on approach, keyed only to horizontal position.
    const tower = s.sections.find(
      (p) => p.tower && Math.abs(p.tower.x - x) < 13,
    )?.tower;
    const approach = tower
      ? T.MathUtils.smoothstep(tower.x - x, -4, 3) *
        (1 - T.MathUtils.smoothstep(tower.x - x, 6, 13))
      : 0;
    camera.fov = portrait ? 49 : 36 + approach * 7;
    camera.updateProjectionMatrix();
    camera.lookAt(x + aim, follow + 1.42 + approach * 1.1, 0);
    for (const label of labels) label.visible = false;
    canvas.dataset.camera = camera.position.x.toFixed(3);
    // Tile the landscape independently from the course.
    for (let k = -1; k < 7; k++) {
      const j = Math.floor(x / 12) + k,
        X = j * 12;
      draw(
        "hill",
        s.bonus ? (j % 2 ? 0x1371d9 : 0x24caff) : j % 2 ? 0x6fd656 : 0x38be88,
        X,
        -6,
        -14,
        26,
        15 + 4 * Math.sin(j * 3),
        19,
        0,
        false,
      );
      if (j % 2 === 0)
        draw(
          "mountain",
          0,
          X,
          -8,
          -31,
          1,
          0.98 + 0.22 * Math.cos(j),
          1,
          0,
          false,
        );
      draw(
        "island",
        0,
        X + 3,
        -2.35 + 0.36 * Math.sin(j + now * 0.5),
        -7 - 2 * Math.cos(j),
        0.71,
        0.78,
        0.8,
        0,
        false,
      );
      if (k > 1) draw("island", 0, X, -6, 5, 0.85, 0.89, 0.85, 0, false);
      const cloudX = X + Math.sin(now * 0.19 + j) * 2;
      for (let i = -1; i <= 1; i++)
        draw(
          "orb",
          0xffffff,
          cloudX + i * 2,
          5 + 2 * Math.cos(j * 4),
          -13 - (j % 3) * 4,
          5,
          i ? 1.5 : 3,
          3,
          0,
          false,
        );
    }
    for (const p of s.sections) {
      if (p.from > x + 23 || p.to < x - 7) continue;
      const top = p.top,
        mid = (p.from + p.to) / 2,
        len = p.to - p.from,
        width = p.narrow ? 1.58 : 3.15;
      const height = top + 4.7 + 0.62 * Math.sin(p.index * 3);
      draw(
        "cube",
        s.bonus ? 0xbdeaff : 0xffffff,
        mid,
        top - height / 2,
        0,
        len,
        height,
        width,
      );
      draw(
        "cube",
        s.bonus ? 0xffc829 : rush ? 0x0760ff : 0x149cdf,
        mid,
        top - 0.23,
        0,
        len + 0.012,
        0.105,
        width + 0.012,
      );
      draw(
        "cube",
        0x385589,
        mid,
        top - height,
        0,
        len - 0.09,
        0.23,
        width - 0.09,
      );
      if (p.second)
        for (const z of [-0.42, 0.42])
          draw("cube", 0x1ba8ff, p.from + 0.23, top + 0.005, z, 0.1, 0.01, 0.5);
      if (p.tower && p.tower.zone === -1 && p.tower.x > x - 1) {
        const tx = p.tower.x;
        for (let j = 0; j < zoneLabels.length; j++) {
          const h =
              j === zoneLabels.length - 1 ? TOWER_HEIGHT - j * BAND : BAND,
            y = top + j * BAND + h / 2;
          draw("box", zoneColors[j], tx + 0.26, y, 0, 0.52, h, 2.2);
          const l = labels[j];
          l.visible = true;
          l.position.set(tx - 0.03, y, 0);
        }
      }
      for (const h of p.hazards) {
        const { x: X, w, kind } = h,
          red = 0xff1561;
        if (
          kind === "spikes" ||
          kind === "block" ||
          kind === "rotor" ||
          kind === "barrier"
        )
          draw("cube", 0x324566, X, top - 1.75, 0, w, 3.5, 1.95);
        if (kind === "spikes") {
          const n = Math.ceil(w / 0.43);
          for (let j = 0; j < n; j++)
            for (const z of [-0.5, 0, 0.5])
              draw(
                "spike",
                red,
                X - w / 2 + (w * (j + 0.5)) / n,
                top + spikeHeight(h,s.tick)/2,
                z,
                w / n,
                spikeHeight(h,s.tick),
                0.5,
              );
        } else if (kind === "rotor") {
          draw("box", 0x28436a, X, top + 0.55, 0, 0.26, 1.1, 0.32);
          draw("box", red, X, top + 1.1, 0, 1.9, 0.3, 1.6, swing(h, s.tick));
          draw("orb", 0xffcb05, X, top + 1.1, 0.82, 0.29);
        } else {
          if (kind === "laser" || kind === "gate") {
            const y = kind === "gate" ? GATE : LASER;
            for (const z of [-1, 1])
              draw(
                "cube",
                0x355584,
                X,
                top + y / 2,
                z * 1.28,
                0.19,
                y + 0.48,
                0.2,
              );
            draw("cube", red, X, top + y + 0.12, 0, 0.24, 0.24, 2.6);
            draw("cube", 0xffe5b3, X, top + y + 0.12, 0, 0.25, 0.07, 2.61);
            if (kind === "laser") continue;
          }
          const height = kind === "barrier" ? 0.8 : h.h,
            Y = top + height / 2 + (kind === "barrier" ? lift(h, s.tick) : 0);
          draw(
            "box",
            kind === "block" ? 0x445674 : red,
            X,
            Y,
            0,
            w,
            height,
            1.94,
          );
          for (const z of [-0.68, 0, 0.68])
            draw("cube", 0xffb813, X, Y, z, w + 0.02, height * 0.32, 0.29);
        }
      }
      for (const i of p.items)
        if (!i.done && i.x < x + 32)
          for (const sign of [-1, 1]) {
            const o = draw(food(i, sign), 0, i.x, i.y);
            if (i.kind === "coin") o.rotation.y = now * 3;
          }
    }
    // A contact ellipse anchors the tip even at low shadow resolution.
    const ground = s.sections.find((p) => x >= p.from && x < p.to);
    if (ground && !intro) {
      const floor = ground.top;
      const shade = draw(
        "orb",
        0x6d9abd,
        x,
        floor + 0.006,
        0,
        Math.max(0.18, 1.08 - s.y * 0.13),
        0.012,
        0.34,
        0,
        false,
      );
      shade.material.transparent = true;
      shade.material.opacity = 0.39;
    }
    const key = "knife" + skin;
    if (!geo.has(key)) geo.set(key, blade(skin));
    const bladeMesh = draw(
      key,
      0,
      x,
      intro ? 1.7 + 0.14 * Math.sin(now * 2) : s.y,
      0,
      intro ? 2.35 : 1,
      intro ? 2.35 : 1,
      intro ? 2.35 : 1,
      intro ? 0.66 + 0.16 * Math.sin(now * 1.8) : s.angle,
    );
    if (intro) bladeMesh.rotation.y = -0.42 + 0.25 * Math.sin(now);
    knifeMat.emissiveIntensity = rush ? 0.92 : 0;
    bladeMesh.material = knifeMat;
    if (!intro && !s.grounded && !s.blocked) {
      path.unshift(
        new T.Vector3(
          x + 0.76 * Math.cos(s.angle),
          s.y + 0.76 * Math.sin(s.angle),
          0,
        ),
      );
      if (path.length > 12) path.pop();
    } else path.length = 0;
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1],
        b = path[j],
        r = 0.055 * (1 - j / 13);
      draw(
        "cube",
        rush ? 0x12dfff : 0xe6fcff,
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
        0,
        a.distanceTo(b) + 0.012,
        r,
        r,
        Math.atan2(a.y - b.y, a.x - b.x),
        false,
      );
    }
    if (rush && dt && !s.grounded)
      for (let j = 0; j < 2; j++)
        emit({
          key: "orb",
          x: x - 0.3,
          y: s.y + Math.random() * 0.2,
          z: Math.random() * 0.3,
          vx: -1,
          vy: 1,
          vz: 0,
          life: 0.26,
          color: j ? 0x00aaff : 0x66ffff,
          size: 0.16,
          spin: 0,
        });
    for (let k = bits.length - 1; k >= 0; k--) {
      const b = bits[k];
      b.life -= dt;
      if (b.life <= 0) {
        bits.splice(k, 1);
        continue;
      }
      b.x += dt * b.vx;
      b.y += dt * b.vy;
      b.z += dt * b.vz;
      b.vy -= dt * 20;
      const size = b.size * Math.min(1, b.life * 7);
      const obj = draw(
        b.key,
        b.color,
        b.x,
        b.y,
        b.z,
        size,
        size,
        size,
        b.life * b.spin,
        false,
      );
      obj.rotation.x = (0.95 - b.life) * b.spin;
    }
    for (let j = used; j < pool.length; j++) pool[j].visible = false;
    renderer.render(world, camera);
  }
  return {
    render,
    cut,
    burst,
    dispose() {
      observer.disconnect();
      for (const l of labels) {
        l.geometry.dispose();
        l.material.map?.dispose();
        l.material.dispose();
      }
      geo.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      knifeMat.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
