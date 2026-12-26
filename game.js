import * as THREE from "./vendor/three.module.js";

const PLAYER_RADIUS = 0.3;

export class Arena {
  constructor(container, options) {
    this.container = container;
    this.options = options;
    this.running = true;
    this.paused = true;
    this.keys = new Set();
    this.dragLooking = false;
    this.isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    this.touchMove = {x: 0, y: 0};
    this.joystickTouchId = null;
    this.lookTouchId = null;
    this.yaw = 0;
    this.pitch = 0;
    this.verticalVelocity = 0;
    this.grounded = true;
    this.crouched = false;
    this.position = new THREE.Vector3();
    this.platforms = options.terrain.platforms;
    this.viewMode = options.viewMode;
    this.cameraObstacles = [];
    this.cameraRay = new THREE.Raycaster();
    this.interactionRay = new THREE.Raycaster();
    this.orbs = [];
    this.scene = new THREE.Scene();
    this.scene.background = this.createSkyTexture();
    this.scene.fog = new THREE.Fog(0xcdaa7d, 20, 58);
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
    this.camera.rotation.order = "YXZ";
    this.camera.position.set(0, 1.65, 0);
    this.scene.add(this.camera);
    this.renderer = new THREE.WebGLRenderer({antialias: true});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.prepend(this.renderer.domElement);
    if (this.isTouch) {
      this.setupTouchControls();
      // Insert behind the HUD so its pointer-events:auto Pause button stays
      // on top, while the HUD's transparent areas let touches reach these controls.
      container.insertBefore(this.touchControlsEl, container.querySelector(".hud"));
    }
    this.setupWorld();
    this.scene.updateMatrixWorld(true);
    this.avatar = this.createAvatar(options.skinColor);
    this.scene.add(this.avatar);
    this.updateView();
    this.setupOrbs(options.questions);
    this.resize = this.resize.bind(this);
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onMouseUp = this.onMouseUp.bind(this);
    this.onLockChange = this.onLockChange.bind(this);
    this.onBlur = this.onBlur.bind(this);
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("mousemove", this.onMouseMove);
    this.renderer.domElement.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    document.addEventListener("pointerlockchange", this.onLockChange);
    this.resize();
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  createAvatar(color) {
    const avatar = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 1, 12),
      new THREE.MeshStandardMaterial({color}));
    body.position.y = 0.8;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10),
      new THREE.MeshStandardMaterial({color: 0xc3e7ed}));
    head.position.y = 1.5;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.14),
      new THREE.MeshStandardMaterial({color: 0x11283f}));
    visor.position.set(0, 1.53, 0.23);
    avatar.add(body, head, visor);
    return avatar;
  }

  setViewMode(mode) {
    this.viewMode = mode;
    this.updateView();
  }

  setupTouchControls() {
    const root = document.createElement("div");
    root.className = "touch-controls";
    root.innerHTML = `
      <div class="touch-look"></div>
      <div class="touch-joystick"><div class="touch-joystick-knob"></div></div>
      <div class="touch-buttons">
        <button type="button" class="touch-btn" data-touch="jump">Jump</button>
        <button type="button" class="touch-btn" data-touch="crouch">Crouch</button>
        <button type="button" class="touch-btn" data-touch="collect">E</button>
      </div>`;
    this.touchControlsEl = root;
    this.touchLookEl = root.querySelector(".touch-look");
    this.touchJoystickEl = root.querySelector(".touch-joystick");
    this.touchJoystickKnob = root.querySelector(".touch-joystick-knob");
    this.onJoystickStart = this.onJoystickStart.bind(this);
    this.onJoystickMove = this.onJoystickMove.bind(this);
    this.onJoystickEnd = this.onJoystickEnd.bind(this);
    this.onLookTouchStart = this.onLookTouchStart.bind(this);
    this.onLookTouchMove = this.onLookTouchMove.bind(this);
    this.onLookTouchEnd = this.onLookTouchEnd.bind(this);
    this.onTouchButton = this.onTouchButton.bind(this);
    this.touchJoystickEl.addEventListener("touchstart", this.onJoystickStart, {passive: false});
    this.touchJoystickEl.addEventListener("touchmove", this.onJoystickMove, {passive: false});
    this.touchJoystickEl.addEventListener("touchend", this.onJoystickEnd);
    this.touchJoystickEl.addEventListener("touchcancel", this.onJoystickEnd);
    this.touchLookEl.addEventListener("touchstart", this.onLookTouchStart, {passive: false});
    this.touchLookEl.addEventListener("touchmove", this.onLookTouchMove, {passive: false});
    this.touchLookEl.addEventListener("touchend", this.onLookTouchEnd);
    this.touchLookEl.addEventListener("touchcancel", this.onLookTouchEnd);
    for (const button of root.querySelectorAll(".touch-btn")) {
      button.addEventListener("touchstart", this.onTouchButton, {passive: false});
    }
  }

  onJoystickStart(event) {
    event.preventDefault();
    if (this.joystickTouchId !== null) return;
    const touch = event.changedTouches[0];
    this.joystickTouchId = touch.identifier;
    this.updateJoystick(touch);
  }
  onJoystickMove(event) {
    const touch = [...event.changedTouches].find((t) => t.identifier === this.joystickTouchId);
    if (!touch) return;
    event.preventDefault();
    this.updateJoystick(touch);
  }
  onJoystickEnd(event) {
    if (![...event.changedTouches].some((t) => t.identifier === this.joystickTouchId)) return;
    this.joystickTouchId = null;
    this.touchMove = {x: 0, y: 0};
    this.touchJoystickKnob.style.transform = "translate(0, 0)";
  }
  updateJoystick(touch) {
    const rect = this.touchJoystickEl.getBoundingClientRect();
    const radius = rect.width / 2;
    let dx = touch.clientX - (rect.left + radius);
    let dy = touch.clientY - (rect.top + radius);
    const distance = Math.hypot(dx, dy);
    if (distance > radius) { dx = (dx / distance) * radius; dy = (dy / distance) * radius; }
    this.touchMove = distance > 8 ? {x: dx / radius, y: dy / radius} : {x: 0, y: 0};
    this.touchJoystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  onLookTouchStart(event) {
    event.preventDefault();
    if (this.lookTouchId !== null) return;
    const touch = event.changedTouches[0];
    this.lookTouchId = touch.identifier;
    this.lastLookX = touch.clientX;
    this.lastLookY = touch.clientY;
  }
  onLookTouchMove(event) {
    const touch = [...event.changedTouches].find((t) => t.identifier === this.lookTouchId);
    if (!touch) return;
    event.preventDefault();
    this.applyLook(touch.clientX - this.lastLookX, touch.clientY - this.lastLookY);
    this.lastLookX = touch.clientX;
    this.lastLookY = touch.clientY;
  }
  onLookTouchEnd(event) {
    if ([...event.changedTouches].some((t) => t.identifier === this.lookTouchId)) this.lookTouchId = null;
  }
  onTouchButton(event) {
    event.preventDefault();
    if (!this.running || this.paused) return;
    switch (event.currentTarget.dataset.touch) {
      case "jump": this.tryJump(); break;
      case "crouch": this.keys.add("TouchCrouch"); event.currentTarget.addEventListener("touchend",
        () => this.keys.delete("TouchCrouch"), {once: true}); break;
      case "collect": this.tryCollect(); break;
    }
  }

  updateView() {
    const eyeHeight = this.crouched ? 1.05 : 1.65;
    this.avatar.position.copy(this.position);
    this.avatar.rotation.y = this.yaw;
    this.avatar.scale.y = this.crouched ? 0.65 : 1;
    this.camera.rotation.set(this.pitch, this.yaw + Math.PI, 0);
    this.camera.position.set(this.position.x, eyeHeight + this.position.y, this.position.z);
    this.avatar.visible = this.viewMode === "third-person";
    if (this.viewMode === "third-person") {
      this.camera.position.y += 0.4;
      const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion);
      this.cameraRay.set(this.camera.position, direction);
      this.cameraRay.far = 4;
      const hit = this.cameraRay.intersectObjects(this.cameraObstacles, false)[0];
      const distance = hit ? Math.max(0, hit.distance - 0.25) : 4;
      this.camera.position.addScaledVector(direction, distance);
      this.avatar.visible = distance > 0.8;
    }
  }

  disposeObject(object) {
    object.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
          if (material.map) material.map.dispose();
          material.dispose();
        }
      }
    });
  }

  createSkyTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, "#bcd7f0");
    gradient.addColorStop(0.45, "#f3e2c2");
    gradient.addColorStop(0.75, "#f0a868");
    gradient.addColorStop(1, "#d98f5e");
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  // Original procedural textures (no external images) for a grounded, masonry
  // competitive-map look: weathered stone blocks, wood planks and sheet metal.
  createMasonryTexture(base, mortar, size = 256) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d");
    context.fillStyle = base;
    context.fillRect(0, 0, size, size);
    for (let i = 0; i < 220; i++) {
      context.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)";
      context.fillRect(Math.random() * size, Math.random() * size, 4 + Math.random() * 10, 4 + Math.random() * 10);
    }
    context.strokeStyle = mortar;
    context.lineWidth = 2;
    const rows = 6, cols = 6;
    for (let r = 0; r <= rows; r++) {
      const y = (size / rows) * r;
      context.beginPath(); context.moveTo(0, y); context.lineTo(size, y); context.stroke();
    }
    for (let c = 0; c <= cols; c++) {
      const x = (size / cols) * c;
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, size); context.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  createWoodTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d");
    context.fillStyle = "#8a5a34";
    context.fillRect(0, 0, 128, 128);
    context.strokeStyle = "rgba(90,55,25,0.5)";
    for (let i = 0; i < 10; i++) {
      context.lineWidth = 1 + Math.random();
      context.beginPath();
      let y = Math.random() * 128;
      context.moveTo(0, y);
      for (let x = 0; x <= 128; x += 16) { y += (Math.random() - 0.5) * 6; context.lineTo(x, y); }
      context.stroke();
    }
    context.strokeStyle = "#5a3719";
    context.lineWidth = 3;
    for (const x of [0, 42, 84, 126]) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, 128); context.stroke(); }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  createMetalTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d");
    context.fillStyle = "#8d8f93";
    context.fillRect(0, 0, 128, 128);
    context.fillStyle = "#55575c";
    for (const y of [8, 64, 120]) context.fillRect(0, y, 128, 6);
    context.fillStyle = "#a7a9ad";
    for (let i = 0; i < 20; i++) context.fillRect(Math.random() * 128, Math.random() * 128, 2, 10);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  setupWorld() {
    this.scene.add(new THREE.HemisphereLight(0xfff1d9, 0x6b5636, 1.3));
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.1);
    sun.position.set(10, 16, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 42;
    sun.shadow.bias = -0.0015;
    this.scene.add(sun);

    const floorTexture = this.createMasonryTexture("#9c9486", "rgba(70,60,45,0.35)");
    floorTexture.repeat.set(10, 10);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(38, 38),
      new THREE.MeshStandardMaterial({map: floorTexture, roughness: 0.95}));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.cameraObstacles.push(floor);

    const platformTexture = this.createMasonryTexture("#c7b795", "rgba(90,70,45,0.4)");
    platformTexture.repeat.set(2, 2);

    // One lane-paint trail per colored route, from spawn toward its first platform.
    const firstOfEachLane = new Map();
    for (const platform of this.platforms) {
      const key = platform.glow;
      if (!firstOfEachLane.has(key) || platform.height < firstOfEachLane.get(key).height) firstOfEachLane.set(key, platform);
    }
    for (const platform of firstOfEachLane.values()) {
      const length = Math.hypot(platform.x, platform.z);
      const paint = new THREE.Mesh(new THREE.PlaneGeometry(1, length),
        new THREE.MeshBasicMaterial({color: platform.glow, transparent: true, opacity: 0.25}));
      paint.rotation.x = -Math.PI / 2;
      paint.rotation.z = -Math.atan2(platform.x, platform.z);
      paint.position.set(platform.x / 2, 0.012, platform.z / 2);
      this.scene.add(paint);
    }

    for (const platform of this.platforms) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(platform.width, platform.height, platform.depth),
        new THREE.MeshStandardMaterial({map: platformTexture, roughness: 0.85}));
      block.position.set(platform.x, platform.height / 2, platform.z);
      block.castShadow = true;
      block.receiveShadow = true;
      this.scene.add(block);
      this.cameraObstacles.push(block);

      // A lane-colored banner marks each platform, like a competitive map's callout flag.
      const bannerPosition = [platform.x, platform.height + 0.45, platform.z - platform.depth / 2 + 0.05];
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7),
        new THREE.MeshStandardMaterial({color: platform.glow, side: THREE.DoubleSide, roughness: 0.6}));
      banner.position.set(...bannerPosition);
      this.scene.add(banner);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6),
        new THREE.MeshStandardMaterial({color: 0x3c3426}));
      pole.position.set(...bannerPosition);
      this.scene.add(pole);

      // A glowing landing-pad ring on top, like a competitive map's objective marker.
      const pad = new THREE.Mesh(new THREE.RingGeometry(platform.width / 3, platform.width / 2.4, 24),
        new THREE.MeshBasicMaterial({color: platform.glow, transparent: true, opacity: 0.7, side: THREE.DoubleSide}));
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(platform.x, platform.height + 0.02, platform.z);
      this.scene.add(pad);

      // Hazard-stripe trim along the jump-off edge, for a legible parkour look.
      const stripeCount = Math.max(2, Math.round(platform.width));
      for (let i = 0; i < stripeCount; i++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(platform.width / stripeCount * 0.6, 0.06, 0.12),
          new THREE.MeshBasicMaterial({color: i % 2 === 0 ? 0xffd23f : 0x202020}));
        stripe.position.set(platform.x - platform.width / 2 + (i + 0.5) * (platform.width / stripeCount),
          platform.height + 0.03, platform.z - platform.depth / 2 - 0.02);
        this.scene.add(stripe);
      }
    }

    const wallTexture = this.createMasonryTexture("#8a8172", "rgba(50,40,30,0.4)");
    wallTexture.repeat.set(10, 2);
    const boundaryMaterial = new THREE.MeshStandardMaterial({map: wallTexture, roughness: 0.9});
    for (const [x, z, w, d] of [[0, -19, 38, 0.4], [0, 19, 38, 0.4], [-19, 0, 0.4, 38], [19, 0, 0.4, 38]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 6, d), boundaryMaterial);
      wall.position.set(x, 3, z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
      this.cameraObstacles.push(wall);
    }

    const pillarTexture = this.createMasonryTexture("#978a6e", "rgba(60,45,30,0.4)");
    const pillarGlowColors = [0x39d6b4, 0xc9aaff, 0xff8fc2, 0xffd766];
    const corners = [[-13, -13], [13, -13], [-13, 13], [13, 13]];
    for (let i = 0; i < corners.length; i++) {
      const [x, z] = corners[i];
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 5, 6),
        new THREE.MeshStandardMaterial({map: pillarTexture, roughness: 0.9}));
      pillar.position.set(x, 2.5, z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);
      this.cameraObstacles.push(pillar);
      // A lantern glow on top, replacing the previous flat accent sphere.
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8),
        new THREE.MeshStandardMaterial({color: pillarGlowColors[i], emissive: pillarGlowColors[i], emissiveIntensity: 0.8}));
      lantern.position.set(x, 5.2, z);
      this.scene.add(lantern);
    }

    this.addProps();
  }

  // Purely decorative set-dressing: deliberately excluded from this.cameraObstacles
  // so props can never block movement, jumps, or an orb's line of sight. Positions
  // are chosen clear of every lane's footprint and tested approach path.
  addProps() {
    const crateMaterial = new THREE.MeshStandardMaterial({map: this.createWoodTexture(), roughness: 0.85});
    const barrelMaterial = new THREE.MeshStandardMaterial({map: this.createMetalTexture(), roughness: 0.6, metalness: 0.4});
    const leafMaterial = new THREE.MeshStandardMaterial({color: 0x4f7a3f, roughness: 0.9});
    const trunkMaterial = new THREE.MeshStandardMaterial({color: 0x5a4028, roughness: 0.9});
    for (const [x, z] of [[-16, -16], [16, -16], [-16, 16], [4, -16], [-16, 4]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), crateMaterial);
      crate.position.set(x, 0.5, z);
      crate.rotation.y = Math.random() * Math.PI;
      crate.castShadow = true;
      crate.receiveShadow = true;
      this.scene.add(crate);
    }
    for (const [x, z] of [[16, 16], [-16, -4], [16, 4]]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.9, 12), barrelMaterial);
      barrel.position.set(x, 0.45, z);
      barrel.castShadow = true;
      barrel.receiveShadow = true;
      this.scene.add(barrel);
    }
    for (const [x, z] of [[-17, 10], [17, -10], [10, 17], [-10, -17]]) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.4, 6), trunkMaterial);
      trunk.position.y = 0.7;
      const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 8), leafMaterial);
      leaves.position.y = 2.1;
      tree.add(trunk, leaves);
      tree.position.set(x, 0, z);
      tree.traverse((child) => { child.castShadow = true; child.receiveShadow = true; });
      this.scene.add(tree);
    }
  }

  setupOrbs(questions) {
    for (const question of questions) {
      if (question.answered) continue;
      const [x, groundY, z] = this.options.terrain.orbs[question.id];
      const group = new THREE.Group();
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48, 2), new THREE.MeshStandardMaterial({
        color: 0x74ffe0, emissive: 0x2da993, emissiveIntensity: 1.1, roughness: 0.25, metalness: 0.5,
      }));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.035, 8, 40), new THREE.MeshBasicMaterial({color: 0x94ffe8}));
      ring.rotation.x = Math.PI / 2;
      group.add(orb, ring);
      group.position.set(x, groundY + 1.4, z);
      this.scene.add(group);
      this.orbs.push({question, group, x, groundY, z});
    }
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  resume() {
    this.paused = false;
    if (this.isTouch) return; // Touch uses the on-screen look pad instead of pointer lock.
    try {
      const request = this.renderer.domElement.requestPointerLock();
      if (request?.catch) request.catch(() => this.options.onPointerUnavailable());
    } catch (error) {
      this.options.onPointerUnavailable();
    }
  }

  pause() {
    this.paused = true;
    this.keys.clear();
    this.dragLooking = false;
    this.crouched = false;
    this.touchMove = {x: 0, y: 0};
    this.joystickTouchId = null;
    this.lookTouchId = null;
    if (this.touchJoystickKnob) this.touchJoystickKnob.style.transform = "translate(0, 0)";
    this.updateView();
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
  }

  onLockChange() {
    if (this.running && !this.paused && document.pointerLockElement !== this.renderer.domElement) {
      this.pause();
      this.options.onPause();
    }
  }

  onBlur() {
    if (this.running && !this.paused) {
      this.pause();
      this.options.onPause();
    }
  }

  onKeyDown(event) {
    if (!this.running || this.paused) return;
    if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "ControlLeft", "ControlRight"].includes(event.code)) event.preventDefault();
    if (event.repeat) return;
    this.keys.add(event.code);
    if (event.code === "Space") this.tryJump();
    if (event.code === "KeyE") this.tryCollect();
    if (event.code === "Escape") {
      this.pause();
      this.options.onPause();
    }
  }

  tryJump() {
    if (this.grounded) {
      this.verticalVelocity = 6;
      this.grounded = false;
    }
  }

  tryCollect() {
    const nearest = this.closestOrb();
    if (nearest) {
      this.pause();
      this.options.onOrb(nearest.question);
    }
  }

  onKeyUp(event) { this.keys.delete(event.code); }
  onMouseDown(event) {
    if (!this.running || this.paused || event.button !== 0
        || document.pointerLockElement === this.renderer.domElement) return;
    this.dragLooking = true;
    this.lastMouseX = event.clientX;
    this.lastMouseY = event.clientY;
    event.preventDefault();
  }
  onMouseUp(event) {
    if (!event || event.button === 0) this.dragLooking = false;
  }
  onMouseMove(event) {
    if (!this.running || this.paused) return;
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (!locked && !this.dragLooking) return;
    if (!locked && !(event.buttons & 1)) {
      this.onMouseUp();
      return;
    }
    const dx = locked ? event.movementX : event.clientX - this.lastMouseX;
    const dy = locked ? event.movementY : event.clientY - this.lastMouseY;
    this.lastMouseX = event.clientX;
    this.lastMouseY = event.clientY;
    this.applyLook(dx, dy);
  }
  applyLook(dx, dy) {
    this.yaw -= dx * 0.0025;
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * 0.0025));
  }
  closestOrb() {
    return this.orbs.find((orb) => {
      if (Math.hypot(orb.x - this.position.x, orb.z - this.position.z) >= 1.8
          || Math.abs(orb.groundY - this.position.y) >= 0.45) return false;
      const origin = this.position.clone().add(new THREE.Vector3(0, 1.2, 0));
      const direction = orb.group.position.clone().sub(origin);
      this.interactionRay.set(origin, direction.clone().normalize());
      this.interactionRay.far = direction.length();
      return this.interactionRay.intersectObjects(this.cameraObstacles, false).length === 0;
    });
  }
  overlapsBlock(block, x, z) {
    const dx = Math.max(Math.abs(x - block.x) - block.width / 2, 0);
    const dz = Math.max(Math.abs(z - block.z) - block.depth / 2, 0);
    return dx * dx + dz * dz < PLAYER_RADIUS * PLAYER_RADIUS;
  }
  surfaceHeight(x, z, below) {
    let height = 0;
    for (const platform of this.platforms) {
      if (platform.height <= below + 0.001 && this.overlapsBlock(platform, x, z)) {
        height = Math.max(height, platform.height);
      }
    }
    return height;
  }
  movePlayer(dt, dx, dz) {
    const oldY = this.position.y;
    const nextY = oldY + this.verticalVelocity * dt - 9 * dt * dt;
    this.verticalVelocity -= 18 * dt;
    const clearance = Math.max(oldY, nextY);
    const canMoveTo = (x, z) => this.platforms.every((block) =>
      block.height <= clearance + 0.001 || !this.overlapsBlock(block, x, z));
    const nextX = THREE.MathUtils.clamp(this.position.x + dx, -18, 18);
    const nextZ = THREE.MathUtils.clamp(this.position.z + dz, -18, 18);
    if (canMoveTo(nextX, this.position.z)) this.position.x = nextX;
    if (canMoveTo(this.position.x, nextZ)) this.position.z = nextZ;
    const ground = this.surfaceHeight(this.position.x, this.position.z, oldY);
    this.grounded = this.verticalVelocity <= 0 && nextY <= ground;
    this.position.y = this.grounded ? ground : nextY;
    if (this.grounded) this.verticalVelocity = 0;
  }
  removeOrb(id) {
    const index = this.orbs.findIndex((orb) => orb.question.id === id);
    if (index >= 0) {
      this.scene.remove(this.orbs[index].group);
      this.orbs.splice(index, 1);
    }
  }
  tick(now) {
    if (!this.running) return;
    const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
    this.lastFrame = now;
    if (!this.paused) {
      this.crouched = this.keys.has("ControlLeft") || this.keys.has("ControlRight") || this.keys.has("TouchCrouch");
      const forward = Number(this.keys.has("KeyW") || this.keys.has("ArrowUp")) - Number(this.keys.has("KeyS") || this.keys.has("ArrowDown")) - this.touchMove.y;
      const sideways = Number(this.keys.has("KeyD") || this.keys.has("ArrowRight")) - Number(this.keys.has("KeyA") || this.keys.has("ArrowLeft")) + this.touchMove.x;
      const length = Math.hypot(forward, sideways) || 1;
      const speed = (this.crouched ? 2.5 : 5) * dt / length;
      this.movePlayer(dt, (forward * Math.sin(this.yaw) - sideways * Math.cos(this.yaw)) * speed,
        (forward * Math.cos(this.yaw) + sideways * Math.sin(this.yaw)) * speed);
    }
    this.updateView();
    for (const orb of this.orbs) {
      orb.group.position.y = orb.groundY + 1.4 + Math.sin(now / 600 + orb.x) * 0.15;
      orb.group.rotation.y += dt;
    }
    this.options.onNearby(!this.paused && Boolean(this.closestOrb()));
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }
  destroy() {
    this.running = false;
    this.pause();
    cancelAnimationFrame(this.frame);
    this.touchControlsEl?.remove();
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("mousemove", this.onMouseMove);
    this.renderer.domElement.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    this.disposeObject(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
