import * as THREE from 'three';

// ============================================================================
// CONSTANTS & CONFIG
// ============================================================================
const CONFIG = {
  // Robot
  ROBOT_HEIGHT: 12,
  ROBOT_WIDTH: 5,
  ROBOT_SPEED: 15,
  ROBOT_SPRINT_MULTIPLIER: 1.8,
  ROBOT_JUMP_FORCE: 25,
  ROBOT_GRAVITY: 50,
  ROBOT_MAX_HP: 100,
  ROBOT_PUNCH_RANGE: 10,
  ROBOT_PUNCH_DAMAGE: 50,
  ROBOT_SHOCKWAVE_RANGE: 25,
  ROBOT_SHOCKWAVE_DAMAGE: 100,
  ROBOT_SHOCKWAVE_COOLDOWN: 5,

  // Soldiers
  SOLDIER_SPEED: 6,
  SOLDIER_HP: 30,
  SOLDIER_DAMAGE: 5,
  SOLDIER_FIRE_RATE: 1.5,
  SOLDIER_SPAWN_RADIUS: 80,
  SOLDIER_ATTACK_RANGE: 40,

  // Waves
  TOTAL_WAVES: 5,
  SOLDIERS_PER_WAVE_BASE: 5,
  SOLDIERS_PER_WAVE_INCREMENT: 3,
  WAVE_DELAY: 3,

  // City
  CITY_SIZE: 200,
  BUILDING_COUNT: 40,
  CAR_COUNT: 20,
  STREETLIGHT_COUNT: 30,

  // Camera
  CAMERA_DISTANCE: 30,
  CAMERA_HEIGHT: 15,
  CAMERA_SMOOTHING: 5,

  // Thrown object
  THROW_FORCE: 60,
  THROW_DAMAGE: 80,
};

// ============================================================================
// AUDIO SYSTEM (WebAudio beeps)
// ============================================================================
class AudioSystem {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    return this.ctx;
  }

  playBeep(freq: number, duration: number, volume: number = 0.3) {
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch { /* Audio not available */ }
  }

  punch() { this.playBeep(80, 0.15, 0.4); }
  shockwave() { this.playBeep(40, 0.5, 0.5); }
  jump() { this.playBeep(200, 0.1, 0.2); }
  hurt() { this.playBeep(100, 0.2, 0.3); }
  soldierDeath() { this.playBeep(300, 0.1, 0.15); }
  shoot() { this.playBeep(800, 0.05, 0.1); }
  throwSound() { this.playBeep(150, 0.2, 0.3); }
  win() { this.playBeep(440, 0.3, 0.4); setTimeout(() => this.playBeep(660, 0.5, 0.4), 200); }
  lose() { this.playBeep(200, 0.5, 0.4); setTimeout(() => this.playBeep(100, 0.8, 0.4), 300); }
}

const audio = new AudioSystem();

// ============================================================================
// INPUT MANAGER
// ============================================================================
class InputManager {
  keys: { [key: string]: boolean } = {};
  mouse = { x: 0, y: 0, dx: 0, dy: 0, left: false, right: false };
  private locked = false;

  constructor(canvas: HTMLCanvasElement) {
    document.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'Space') e.preventDefault();
    });
    document.addEventListener('keyup', (e) => this.keys[e.code] = false);

    document.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.mouse.dx += e.movementX;
        this.mouse.dy += e.movementY;
      }
    });

    document.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouse.left = true;
      if (e.button === 2) this.mouse.right = true;
    });

    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });

    canvas.addEventListener('click', () => {
      canvas.requestPointerLock();
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  consumeMouseDelta() {
    const dx = this.mouse.dx;
    const dy = this.mouse.dy;
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    return { dx, dy };
  }

  isLocked() { return this.locked; }
}

// ============================================================================
// ENTITY BASE
// ============================================================================
interface Entity {
  mesh: THREE.Object3D;
  update(dt: number): void;
  isAlive(): boolean;
}

// ============================================================================
// ROBOT (Player)
// ============================================================================
class Robot implements Entity {
  mesh: THREE.Group;
  hp = CONFIG.ROBOT_MAX_HP;
  velocity = new THREE.Vector3();
  rotation = { x: 0, y: 0 };
  isGrounded = true;
  shockwaveCooldown = 0;
  punchCooldown = 0;
  heldObject: Car | null = null;
  private body: THREE.Mesh;
  private head: THREE.Mesh;
  private leftArm: THREE.Mesh;
  private rightArm: THREE.Mesh;
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;
  private walkCycle = 0;

  constructor() {
    this.mesh = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x445566, metalness: 0.8, roughness: 0.3 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xff4400, metalness: 0.6, roughness: 0.4 });

    // Body (torso)
    this.body = new THREE.Mesh(
      new THREE.BoxGeometry(CONFIG.ROBOT_WIDTH, CONFIG.ROBOT_HEIGHT * 0.4, CONFIG.ROBOT_WIDTH * 0.6),
      bodyMat
    );
    this.body.position.y = CONFIG.ROBOT_HEIGHT * 0.5;
    this.body.castShadow = true;
    this.mesh.add(this.body);

    // Head
    this.head = new THREE.Mesh(
      new THREE.BoxGeometry(CONFIG.ROBOT_WIDTH * 0.5, CONFIG.ROBOT_WIDTH * 0.4, CONFIG.ROBOT_WIDTH * 0.4),
      bodyMat
    );
    this.head.position.y = CONFIG.ROBOT_HEIGHT * 0.75;
    this.head.castShadow = true;
    this.mesh.add(this.head);

    // Eyes (accent)
    const eyeGeo = new THREE.BoxGeometry(CONFIG.ROBOT_WIDTH * 0.15, 0.3, 0.2);
    const leftEye = new THREE.Mesh(eyeGeo, accentMat);
    leftEye.position.set(-0.6, CONFIG.ROBOT_HEIGHT * 0.76, CONFIG.ROBOT_WIDTH * 0.2);
    this.mesh.add(leftEye);
    const rightEye = new THREE.Mesh(eyeGeo, accentMat);
    rightEye.position.set(0.6, CONFIG.ROBOT_HEIGHT * 0.76, CONFIG.ROBOT_WIDTH * 0.2);
    this.mesh.add(rightEye);

    // Arms
    const armGeo = new THREE.BoxGeometry(1.2, CONFIG.ROBOT_HEIGHT * 0.35, 1.2);
    this.leftArm = new THREE.Mesh(armGeo, bodyMat);
    this.leftArm.position.set(-CONFIG.ROBOT_WIDTH * 0.7, CONFIG.ROBOT_HEIGHT * 0.45, 0);
    this.leftArm.castShadow = true;
    this.mesh.add(this.leftArm);

    this.rightArm = new THREE.Mesh(armGeo, bodyMat);
    this.rightArm.position.set(CONFIG.ROBOT_WIDTH * 0.7, CONFIG.ROBOT_HEIGHT * 0.45, 0);
    this.rightArm.castShadow = true;
    this.mesh.add(this.rightArm);

    // Legs
    const legGeo = new THREE.BoxGeometry(1.5, CONFIG.ROBOT_HEIGHT * 0.35, 1.5);
    this.leftLeg = new THREE.Mesh(legGeo, bodyMat);
    this.leftLeg.position.set(-CONFIG.ROBOT_WIDTH * 0.25, CONFIG.ROBOT_HEIGHT * 0.17, 0);
    this.leftLeg.castShadow = true;
    this.mesh.add(this.leftLeg);

    this.rightLeg = new THREE.Mesh(legGeo, bodyMat);
    this.rightLeg.position.set(CONFIG.ROBOT_WIDTH * 0.25, CONFIG.ROBOT_HEIGHT * 0.17, 0);
    this.rightLeg.castShadow = true;
    this.mesh.add(this.rightLeg);

    // Chest reactor (accent)
    const reactor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 0.8, 0.3, 8),
      accentMat
    );
    reactor.rotation.x = Math.PI / 2;
    reactor.position.set(0, CONFIG.ROBOT_HEIGHT * 0.55, CONFIG.ROBOT_WIDTH * 0.32);
    this.mesh.add(reactor);

    this.mesh.position.set(0, 0, 0);
  }

  update(dt: number) {
    if (this.shockwaveCooldown > 0) this.shockwaveCooldown -= dt;
    if (this.punchCooldown > 0) this.punchCooldown -= dt;

    // Apply gravity
    if (!this.isGrounded) {
      this.velocity.y -= CONFIG.ROBOT_GRAVITY * dt;
    }

    // Apply velocity
    this.mesh.position.add(this.velocity.clone().multiplyScalar(dt));

    // Ground check
    if (this.mesh.position.y <= 0) {
      this.mesh.position.y = 0;
      this.velocity.y = 0;
      this.isGrounded = true;
    }

    // Animate walk cycle
    const horizontalSpeed = Math.sqrt(this.velocity.x ** 2 + this.velocity.z ** 2);
    if (horizontalSpeed > 0.5 && this.isGrounded) {
      this.walkCycle += dt * horizontalSpeed * 0.5;
      const swing = Math.sin(this.walkCycle) * 0.4;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.5;
      this.rightArm.rotation.x = swing * 0.5;
    } else {
      this.leftLeg.rotation.x *= 0.9;
      this.rightLeg.rotation.x *= 0.9;
      this.leftArm.rotation.x *= 0.9;
      this.rightArm.rotation.x *= 0.9;
    }

    // Update held object position
    if (this.heldObject) {
      const holdPos = this.getHoldPosition();
      this.heldObject.mesh.position.copy(holdPos);
    }
  }

  handleInput(input: InputManager, _dt: number) {
    // Mouse look
    const { dx, dy } = input.consumeMouseDelta();
    this.rotation.y -= dx * 0.002;
    this.rotation.x -= dy * 0.002;
    this.rotation.x = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, this.rotation.x));

    this.mesh.rotation.y = this.rotation.y;

    // Movement
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.rotation.y);
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.rotation.y);

    let speed = CONFIG.ROBOT_SPEED;
    if (input.keys['ShiftLeft'] || input.keys['ShiftRight']) {
      speed *= CONFIG.ROBOT_SPRINT_MULTIPLIER;
    }

    const moveDir = new THREE.Vector3();
    if (input.keys['KeyW']) moveDir.add(forward);
    if (input.keys['KeyS']) moveDir.sub(forward);
    if (input.keys['KeyA']) moveDir.sub(right);
    if (input.keys['KeyD']) moveDir.add(right);

    if (moveDir.length() > 0) {
      moveDir.normalize();
      this.velocity.x = moveDir.x * speed;
      this.velocity.z = moveDir.z * speed;
    } else {
      // Heavy deceleration
      this.velocity.x *= 0.85;
      this.velocity.z *= 0.85;
    }

    // Jump
    if (input.keys['Space'] && this.isGrounded) {
      this.velocity.y = CONFIG.ROBOT_JUMP_FORCE;
      this.isGrounded = false;
      audio.jump();
    }
  }

  getPosition() {
    return this.mesh.position.clone();
  }

  getCenterPosition() {
    return this.mesh.position.clone().add(new THREE.Vector3(0, CONFIG.ROBOT_HEIGHT * 0.5, 0));
  }

  getForward() {
    return new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.rotation.y);
  }

  getHoldPosition() {
    const forward = this.getForward();
    return this.getCenterPosition().add(forward.multiplyScalar(5)).add(new THREE.Vector3(0, 3, 0));
  }

  takeDamage(amount: number) {
    this.hp -= amount;
    audio.hurt();
    if (this.hp < 0) this.hp = 0;
  }

  punch(): THREE.Vector3 {
    if (this.punchCooldown > 0) return new THREE.Vector3();
    this.punchCooldown = 0.4;
    audio.punch();

    // Animate punch
    this.rightArm.rotation.x = -Math.PI / 2;
    setTimeout(() => { this.rightArm.rotation.x = 0; }, 200);

    return this.getCenterPosition().add(this.getForward().multiplyScalar(CONFIG.ROBOT_PUNCH_RANGE * 0.5));
  }

  shockwave(): boolean {
    if (this.shockwaveCooldown > 0) return false;
    this.shockwaveCooldown = CONFIG.ROBOT_SHOCKWAVE_COOLDOWN;
    audio.shockwave();
    return true;
  }

  isAlive() { return this.hp > 0; }
}

// ============================================================================
// SOLDIER (Enemy)
// ============================================================================
class Soldier implements Entity {
  mesh: THREE.Group;
  hp = CONFIG.SOLDIER_HP;
  velocity = new THREE.Vector3();
  fireCooldown = Math.random() * CONFIG.SOLDIER_FIRE_RATE;
  isDying = false;
  deathTimer = 0;

  constructor(position: THREE.Vector3) {
    this.mesh = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x336633 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xddaa88 });

    // Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.0, 0.4), bodyMat);
    body.position.y = 1.0;
    body.castShadow = true;
    this.mesh.add(body);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), skinMat);
    head.position.y = 1.75;
    head.castShadow = true;
    this.mesh.add(head);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.2, 0.6, 0.2);
    const leftLeg = new THREE.Mesh(legGeo, bodyMat);
    leftLeg.position.set(-0.15, 0.3, 0);
    this.mesh.add(leftLeg);
    const rightLeg = new THREE.Mesh(legGeo, bodyMat);
    rightLeg.position.set(0.15, 0.3, 0);
    this.mesh.add(rightLeg);

    // Gun
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    gun.position.set(0.4, 1.1, -0.3);
    this.mesh.add(gun);

    this.mesh.position.copy(position);
  }

  update(dt: number) {
    if (this.isDying) {
      this.deathTimer += dt;
      this.mesh.position.y -= dt * 2;
      this.mesh.scale.multiplyScalar(0.95);
      return;
    }

    this.fireCooldown -= dt;
  }

  moveToward(target: THREE.Vector3, dt: number, soldiers: Soldier[]) {
    if (this.isDying) return;

    const direction = target.clone().sub(this.mesh.position);
    direction.y = 0;
    const distance = direction.length();

    if (distance > 3) {
      direction.normalize();

      // Simple separation from other soldiers
      for (const other of soldiers) {
        if (other === this || other.isDying) continue;
        const diff = this.mesh.position.clone().sub(other.mesh.position);
        diff.y = 0;
        const dist = diff.length();
        if (dist < 2 && dist > 0) {
          direction.add(diff.normalize().multiplyScalar(0.5));
        }
      }

      direction.normalize();
      this.mesh.position.add(direction.multiplyScalar(CONFIG.SOLDIER_SPEED * dt));
      this.mesh.lookAt(target.x, this.mesh.position.y, target.z);
    }
  }

  canFire(targetDistance: number): boolean {
    return !this.isDying && this.fireCooldown <= 0 && targetDistance < CONFIG.SOLDIER_ATTACK_RANGE;
  }

  fire() {
    this.fireCooldown = CONFIG.SOLDIER_FIRE_RATE + Math.random() * 0.5;
    audio.shoot();
  }

  takeDamage(amount: number) {
    this.hp -= amount;
    if (this.hp <= 0 && !this.isDying) {
      this.isDying = true;
      audio.soldierDeath();
    }
  }

  applyKnockback(direction: THREE.Vector3, force: number) {
    direction.y = 0.5;
    direction.normalize();
    this.mesh.position.add(direction.multiplyScalar(force));
  }

  getPosition() { return this.mesh.position.clone(); }
  isAlive() { return !this.isDying || this.deathTimer < 1; }
  isActive() { return !this.isDying; }
}

// ============================================================================
// PROJECTILE (Bullet)
// ============================================================================
class Projectile implements Entity {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  lifetime = 3;
  damage: number;

  constructor(start: THREE.Vector3, direction: THREE.Vector3, speed: number, damage: number) {
    const geo = new THREE.SphereGeometry(0.15, 4, 4);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffff00 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.copy(start);
    this.velocity = direction.normalize().multiplyScalar(speed);
    this.damage = damage;
  }

  update(dt: number) {
    this.mesh.position.add(this.velocity.clone().multiplyScalar(dt));
    this.lifetime -= dt;
  }

  isAlive() { return this.lifetime > 0; }
}

// ============================================================================
// CAR (Grabbable/Throwable)
// ============================================================================
class Car implements Entity {
  mesh: THREE.Group;
  isGrabbed = false;
  isThrown = false;
  velocity = new THREE.Vector3();
  lifetime = 10;

  constructor(position: THREE.Vector3) {
    this.mesh = new THREE.Group();

    const colors = [0xff4444, 0x4444ff, 0x44ff44, 0xffff44, 0xffffff, 0x444444];
    const color = colors[Math.floor(Math.random() * colors.length)];
    const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.4 });
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x88ccff, metalness: 0.9, roughness: 0.1 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x222222 });

    // Car body
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.8, 4), bodyMat);
    body.position.y = 0.6;
    body.castShadow = true;
    this.mesh.add(body);

    // Cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 2), windowMat);
    cabin.position.y = 1.25;
    cabin.position.z = -0.3;
    cabin.castShadow = true;
    this.mesh.add(cabin);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 8);
    const wheelPositions = [
      [-1.1, 0.4, 1.3], [1.1, 0.4, 1.3],
      [-1.1, 0.4, -1.3], [1.1, 0.4, -1.3]
    ];
    for (const pos of wheelPositions) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(pos[0], pos[1], pos[2]);
      this.mesh.add(wheel);
    }

    this.mesh.position.copy(position);
    this.mesh.rotation.y = Math.random() * Math.PI * 2;
  }

  update(dt: number) {
    if (this.isThrown) {
      this.velocity.y -= 30 * dt; // Gravity
      this.mesh.position.add(this.velocity.clone().multiplyScalar(dt));
      this.mesh.rotation.x += dt * 5;
      this.mesh.rotation.z += dt * 3;
      this.lifetime -= dt;

      if (this.mesh.position.y < 0) {
        this.mesh.position.y = 0;
        this.velocity.set(0, 0, 0);
        this.isThrown = false;
      }
    }
  }

  grab() {
    this.isGrabbed = true;
    this.mesh.rotation.set(0, 0, 0);
  }

  throw(direction: THREE.Vector3) {
    this.isGrabbed = false;
    this.isThrown = true;
    this.velocity = direction.normalize().multiplyScalar(CONFIG.THROW_FORCE);
    this.velocity.y = 10;
    this.lifetime = 5;
    audio.throwSound();
  }

  getPosition() { return this.mesh.position.clone(); }
  isAlive() { return !this.isThrown || this.lifetime > 0; }
}

// ============================================================================
// CITY GENERATOR
// ============================================================================
class City {
  group: THREE.Group;
  buildings: THREE.Mesh[] = [];

  constructor() {
    this.group = new THREE.Group();
    this.generateGround();
    this.generateRoads();
    this.generateBuildings();
    this.generateStreetlights();
  }

  private generateGround() {
    const groundGeo = new THREE.PlaneGeometry(CONFIG.CITY_SIZE * 2, CONFIG.CITY_SIZE * 2);
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private generateRoads() {
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xffff00 });

    // Main roads
    for (let i = -2; i <= 2; i++) {
      // Horizontal roads
      const hRoad = new THREE.Mesh(new THREE.PlaneGeometry(CONFIG.CITY_SIZE * 2, 12), roadMat);
      hRoad.rotation.x = -Math.PI / 2;
      hRoad.position.set(0, 0.01, i * 40);
      this.group.add(hRoad);

      // Center line
      const hLine = new THREE.Mesh(new THREE.PlaneGeometry(CONFIG.CITY_SIZE * 2, 0.3), lineMat);
      hLine.rotation.x = -Math.PI / 2;
      hLine.position.set(0, 0.02, i * 40);
      this.group.add(hLine);

      // Vertical roads
      const vRoad = new THREE.Mesh(new THREE.PlaneGeometry(12, CONFIG.CITY_SIZE * 2), roadMat);
      vRoad.rotation.x = -Math.PI / 2;
      vRoad.position.set(i * 40, 0.01, 0);
      this.group.add(vRoad);

      // Center line
      const vLine = new THREE.Mesh(new THREE.PlaneGeometry(0.3, CONFIG.CITY_SIZE * 2), lineMat);
      vLine.rotation.x = -Math.PI / 2;
      vLine.position.set(i * 40, 0.02, 0);
      this.group.add(vLine);
    }
  }

  private generateBuildings() {
    const colors = [0x666677, 0x556666, 0x665566, 0x777777, 0x445566, 0x554455];

    for (let i = 0; i < CONFIG.BUILDING_COUNT; i++) {
      const width = 8 + Math.random() * 15;
      const depth = 8 + Math.random() * 15;
      const height = 15 + Math.random() * 50;

      const geo = new THREE.BoxGeometry(width, height, depth);
      const mat = new THREE.MeshStandardMaterial({
        color: colors[Math.floor(Math.random() * colors.length)],
        roughness: 0.8
      });
      const building = new THREE.Mesh(geo, mat);

      // Position in grid cells, avoiding roads
      let x, z;
      let attempts = 0;
      do {
        const cellX = Math.floor(Math.random() * 5) - 2;
        const cellZ = Math.floor(Math.random() * 5) - 2;
        x = cellX * 40 + (Math.random() - 0.5) * 20;
        z = cellZ * 40 + (Math.random() - 0.5) * 20;
        attempts++;
      } while (Math.abs(x) < 15 && Math.abs(z) < 15 && attempts < 20); // Keep center clear

      building.position.set(x, height / 2, z);
      building.castShadow = true;
      building.receiveShadow = true;

      // Add windows
      this.addWindows(building, width, height, depth);

      this.buildings.push(building);
      this.group.add(building);
    }
  }

  private addWindows(building: THREE.Mesh, width: number, height: number, depth: number) {
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffffaa });
    const offWindowMat = new THREE.MeshBasicMaterial({ color: 0x222233 });

    const windowSize = 1.5;
    const spacing = 4;

    for (let y = 3; y < height - 2; y += spacing) {
      for (let x = -width / 2 + 2; x < width / 2 - 2; x += spacing) {
        const isLit = Math.random() > 0.4;
        const mat = isLit ? windowMat : offWindowMat;

        // Front and back
        const wFront = new THREE.Mesh(new THREE.PlaneGeometry(windowSize, windowSize * 1.5), mat);
        wFront.position.set(x, y - height / 2, depth / 2 + 0.01);
        building.add(wFront);

        const wBack = new THREE.Mesh(new THREE.PlaneGeometry(windowSize, windowSize * 1.5), mat);
        wBack.position.set(x, y - height / 2, -depth / 2 - 0.01);
        wBack.rotation.y = Math.PI;
        building.add(wBack);
      }

      for (let z = -depth / 2 + 2; z < depth / 2 - 2; z += spacing) {
        const isLit = Math.random() > 0.4;
        const mat = isLit ? windowMat : offWindowMat;

        // Sides
        const wLeft = new THREE.Mesh(new THREE.PlaneGeometry(windowSize, windowSize * 1.5), mat);
        wLeft.position.set(-width / 2 - 0.01, y - height / 2, z);
        wLeft.rotation.y = -Math.PI / 2;
        building.add(wLeft);

        const wRight = new THREE.Mesh(new THREE.PlaneGeometry(windowSize, windowSize * 1.5), mat);
        wRight.position.set(width / 2 + 0.01, y - height / 2, z);
        wRight.rotation.y = Math.PI / 2;
        building.add(wRight);
      }
    }
  }

  private generateStreetlights() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffcc });

    for (let i = 0; i < CONFIG.STREETLIGHT_COUNT; i++) {
      const light = new THREE.Group();

      // Pole
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 8, 6), poleMat);
      pole.position.y = 4;
      pole.castShadow = true;
      light.add(pole);

      // Arm
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 2), poleMat);
      arm.position.set(0, 7.8, 1);
      light.add(arm);

      // Light fixture
      const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.8), lightMat);
      fixture.position.set(0, 7.6, 1.8);
      light.add(fixture);

      // Position along roads
      const roadIndex = Math.floor(Math.random() * 5) - 2;
      const alongRoad = (Math.random() - 0.5) * CONFIG.CITY_SIZE * 1.5;

      if (Math.random() > 0.5) {
        light.position.set(roadIndex * 40 + 7, 0, alongRoad);
      } else {
        light.position.set(alongRoad, 0, roadIndex * 40 + 7);
        light.rotation.y = Math.PI / 2;
      }

      this.group.add(light);
    }
  }

  getBuildingCollisions(position: THREE.Vector3, radius: number): THREE.Vector3 | null {
    for (const building of this.buildings) {
      const bbox = new THREE.Box3().setFromObject(building);
      const closest = new THREE.Vector3();
      bbox.clampPoint(position, closest);

      const distance = position.distanceTo(closest);
      if (distance < radius && distance > 0) {
        const pushDir = position.clone().sub(closest).normalize();
        return pushDir.multiplyScalar(radius - distance);
      }
    }
    return null;
  }
}

// ============================================================================
// SHOCKWAVE EFFECT
// ============================================================================
class ShockwaveEffect {
  mesh: THREE.Mesh;
  lifetime = 0.5;
  maxRadius: number;

  constructor(position: THREE.Vector3, maxRadius: number) {
    const geo = new THREE.RingGeometry(0.1, 1, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x4488ff,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.copy(position);
    this.mesh.position.y = 0.5;
    this.maxRadius = maxRadius;
  }

  update(dt: number) {
    this.lifetime -= dt;
    const progress = 1 - this.lifetime / 0.5;
    const scale = progress * this.maxRadius;
    this.mesh.scale.set(scale, scale, scale);
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - progress);
  }

  isAlive() { return this.lifetime > 0; }
}

// ============================================================================
// GAME CLASS
// ============================================================================
class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private input: InputManager;

  private robot: Robot;
  private soldiers: Soldier[] = [];
  private projectiles: Projectile[] = [];
  private cars: Car[] = [];
  private shockwaves: ShockwaveEffect[] = [];
  private city: City;

  private currentWave = 1;
  private soldiersRemaining = 0;
  private waveDelay = 0;
  private gameOver = false;

  // UI Elements
  private hpBar!: HTMLElement;
  private waveCounter!: HTMLElement;
  private cooldownBar!: HTMLElement;
  private overlay!: HTMLElement;
  private overlayText!: HTMLElement;
  private restartBtn!: HTMLElement;

  constructor() {
    // Renderer
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    if (!canvas) {
      console.error('Canvas element not found');
      throw new Error('Canvas not found');
    }

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    if (!this.renderer) {
      console.error('Failed to create WebGL renderer');
      throw new Error('WebGL not supported');
    }
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a1a2e);
    this.scene.fog = new THREE.Fog(0x1a1a2e, 50, 200);

    // Camera
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);
    this.camera.position.set(0, CONFIG.CAMERA_HEIGHT, CONFIG.CAMERA_DISTANCE);

    // Lighting
    const ambient = new THREE.AmbientLight(0x404060, 0.6);
    this.scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1);
    dirLight.position.set(50, 100, 50);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 300;
    dirLight.shadow.camera.left = -100;
    dirLight.shadow.camera.right = 100;
    dirLight.shadow.camera.top = 100;
    dirLight.shadow.camera.bottom = -100;
    this.scene.add(dirLight);

    // Point lights for atmosphere
    const colors = [0xff4400, 0x4400ff, 0x00ff44];
    for (let i = 0; i < 3; i++) {
      const pointLight = new THREE.PointLight(colors[i], 0.5, 80);
      pointLight.position.set(
        (Math.random() - 0.5) * 100,
        20,
        (Math.random() - 0.5) * 100
      );
      this.scene.add(pointLight);
    }

    // Input
    this.input = new InputManager(canvas);

    // City
    this.city = new City();
    this.scene.add(this.city.group);

    // Robot
    this.robot = new Robot();
    this.scene.add(this.robot.mesh);

    // Spawn cars
    this.spawnCars();

    // UI - with null checks
    const hpBar = document.getElementById('hp-bar');
    const waveCounter = document.getElementById('wave-counter');
    const cooldownBar = document.getElementById('cooldown-bar');
    const overlay = document.getElementById('overlay');
    const overlayText = document.getElementById('overlay-text');
    const restartBtn = document.getElementById('restart-btn');

    if (!hpBar || !waveCounter || !cooldownBar || !overlay || !overlayText || !restartBtn) {
      console.error('Missing UI elements');
      return;
    }

    this.hpBar = hpBar;
    this.waveCounter = waveCounter;
    this.cooldownBar = cooldownBar;
    this.overlay = overlay;
    this.overlayText = overlayText;
    this.restartBtn = restartBtn;

    this.restartBtn.addEventListener('click', () => this.restart());

    // Window resize
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Start first wave
    this.startWave();

    // Start game loop
    this.gameLoop();
  }

  private spawnCars() {
    for (let i = 0; i < CONFIG.CAR_COUNT; i++) {
      const x = (Math.random() - 0.5) * CONFIG.CITY_SIZE;
      const z = (Math.random() - 0.5) * CONFIG.CITY_SIZE;

      // Place on roads
      const roadX = Math.round(x / 40) * 40 + (Math.random() - 0.5) * 5;
      const roadZ = Math.round(z / 40) * 40 + (Math.random() - 0.5) * 5;

      const car = new Car(new THREE.Vector3(
        Math.random() > 0.5 ? roadX : x,
        0,
        Math.random() > 0.5 ? roadZ : z
      ));
      this.cars.push(car);
      this.scene.add(car.mesh);
    }
  }

  private startWave() {
    const soldierCount = CONFIG.SOLDIERS_PER_WAVE_BASE + (this.currentWave - 1) * CONFIG.SOLDIERS_PER_WAVE_INCREMENT;
    this.soldiersRemaining = soldierCount;

    for (let i = 0; i < soldierCount; i++) {
      setTimeout(() => {
        if (this.gameOver) return;

        const angle = Math.random() * Math.PI * 2;
        const distance = CONFIG.SOLDIER_SPAWN_RADIUS + Math.random() * 20;
        const x = Math.cos(angle) * distance;
        const z = Math.sin(angle) * distance;

        const soldier = new Soldier(new THREE.Vector3(x, 0, z));
        this.soldiers.push(soldier);
        this.scene.add(soldier.mesh);
      }, i * 500); // Stagger spawns
    }
  }

  private updateSoldiers(dt: number) {
    const robotPos = this.robot.getPosition();

    for (const soldier of this.soldiers) {
      soldier.update(dt);

      if (soldier.isActive()) {
        soldier.moveToward(robotPos, dt, this.soldiers);

        const distance = soldier.getPosition().distanceTo(robotPos);
        if (soldier.canFire(distance)) {
          soldier.fire();

          // Create bullet toward robot center
          const start = soldier.getPosition().add(new THREE.Vector3(0, 1.2, 0));
          const target = this.robot.getCenterPosition();
          const dir = target.sub(start).normalize();

          // Add some inaccuracy
          dir.x += (Math.random() - 0.5) * 0.1;
          dir.y += (Math.random() - 0.5) * 0.05;
          dir.z += (Math.random() - 0.5) * 0.1;

          const bullet = new Projectile(start, dir, 50, CONFIG.SOLDIER_DAMAGE);
          this.projectiles.push(bullet);
          this.scene.add(bullet.mesh);
        }
      }
    }

    // Clean up dead soldiers
    for (let i = this.soldiers.length - 1; i >= 0; i--) {
      if (!this.soldiers[i].isAlive()) {
        this.scene.remove(this.soldiers[i].mesh);
        this.soldiers.splice(i, 1);
      }
    }
  }

  private updateProjectiles(dt: number) {
    const robotCenter = this.robot.getCenterPosition();

    for (const projectile of this.projectiles) {
      projectile.update(dt);

      // Check collision with robot
      const distance = projectile.mesh.position.distanceTo(robotCenter);
      if (distance < CONFIG.ROBOT_WIDTH) {
        this.robot.takeDamage(projectile.damage);
        projectile.lifetime = 0;
      }

      // Check collision with ground
      if (projectile.mesh.position.y < 0) {
        projectile.lifetime = 0;
      }
    }

    // Clean up dead projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (!this.projectiles[i].isAlive()) {
        this.scene.remove(this.projectiles[i].mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateCars(dt: number) {
    for (const car of this.cars) {
      car.update(dt);

      // Check thrown car collision with soldiers
      if (car.isThrown) {
        for (const soldier of this.soldiers) {
          if (!soldier.isActive()) continue;
          const distance = car.getPosition().distanceTo(soldier.getPosition());
          if (distance < 3) {
            const wasActive = soldier.isActive();
            soldier.takeDamage(CONFIG.THROW_DAMAGE);
            const knockDir = soldier.getPosition().clone().sub(car.getPosition());
            soldier.applyKnockback(knockDir, 5);
            if (wasActive && !soldier.isActive()) {
              this.soldiersRemaining--;
            }
          }
        }
      }
    }

    // Clean up dead cars
    for (let i = this.cars.length - 1; i >= 0; i--) {
      if (!this.cars[i].isAlive()) {
        this.scene.remove(this.cars[i].mesh);
        this.cars.splice(i, 1);
      }
    }
  }

  private updateShockwaves(dt: number) {
    for (const sw of this.shockwaves) {
      sw.update(dt);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      if (!this.shockwaves[i].isAlive()) {
        this.scene.remove(this.shockwaves[i].mesh);
        this.shockwaves.splice(i, 1);
      }
    }
  }

  private handleCombat() {
    const robotPos = this.robot.getPosition();

    // Punch attack
    if (this.input.mouse.left && !this.robot.heldObject) {
      const punchCenter = this.robot.punch();
      if (punchCenter.length() > 0) {
        for (const soldier of this.soldiers) {
          if (!soldier.isActive()) continue;
          const distance = soldier.getPosition().distanceTo(punchCenter);
          if (distance < CONFIG.ROBOT_PUNCH_RANGE) {
            const wasActive = soldier.isActive();
            soldier.takeDamage(CONFIG.ROBOT_PUNCH_DAMAGE);
            const knockDir = soldier.getPosition().clone().sub(robotPos);
            soldier.applyKnockback(knockDir, 8);
            if (wasActive && !soldier.isActive()) {
              this.soldiersRemaining--;
            }
          }
        }
      }
      this.input.mouse.left = false;
    }

    // Shockwave attack
    if (this.input.mouse.right) {
      if (this.robot.shockwave()) {
        // Create visual effect
        const sw = new ShockwaveEffect(robotPos, CONFIG.ROBOT_SHOCKWAVE_RANGE);
        this.shockwaves.push(sw);
        this.scene.add(sw.mesh);

        // Damage soldiers
        for (const soldier of this.soldiers) {
          if (!soldier.isActive()) continue;
          const distance = soldier.getPosition().distanceTo(robotPos);
          if (distance < CONFIG.ROBOT_SHOCKWAVE_RANGE) {
            const wasActive = soldier.isActive();
            soldier.takeDamage(CONFIG.ROBOT_SHOCKWAVE_DAMAGE);
            const knockDir = soldier.getPosition().clone().sub(robotPos);
            soldier.applyKnockback(knockDir, 15);
            if (wasActive && !soldier.isActive()) {
              this.soldiersRemaining--;
            }
          }
        }
      }
      this.input.mouse.right = false;
    }

    // Grab/Throw (E key)
    if (this.input.keys['KeyE']) {
      if (this.robot.heldObject) {
        // Throw
        const throwDir = this.robot.getForward();
        throwDir.y = 0.3;
        this.robot.heldObject.throw(throwDir);
        this.robot.heldObject = null;
      } else {
        // Try to grab nearest car
        let nearestCar: Car | null = null;
        let nearestDist = 15;

        for (const car of this.cars) {
          if (car.isGrabbed || car.isThrown) continue;
          const dist = car.getPosition().distanceTo(robotPos);
          if (dist < nearestDist) {
            nearestDist = dist;
            nearestCar = car;
          }
        }

        if (nearestCar) {
          nearestCar.grab();
          this.robot.heldObject = nearestCar;
        }
      }
      this.input.keys['KeyE'] = false;
    }
  }

  private updateCamera(dt: number) {
    const robotPos = this.robot.getCenterPosition();

    // Calculate ideal camera position
    const cameraOffset = new THREE.Vector3(0, CONFIG.CAMERA_HEIGHT, CONFIG.CAMERA_DISTANCE);
    cameraOffset.applyAxisAngle(new THREE.Vector3(1, 0, 0), this.robot.rotation.x * 0.3);
    cameraOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.robot.rotation.y);

    const idealPos = robotPos.clone().add(cameraOffset);

    // Smooth camera movement
    this.camera.position.lerp(idealPos, CONFIG.CAMERA_SMOOTHING * dt);

    // Simple building collision - push camera out
    const pushOut = this.city.getBuildingCollisions(this.camera.position, 3);
    if (pushOut) {
      this.camera.position.add(pushOut);
    }

    // Keep camera above ground
    if (this.camera.position.y < 3) {
      this.camera.position.y = 3;
    }

    // Look at robot
    const lookTarget = robotPos.clone();
    this.camera.lookAt(lookTarget);
  }

  private updateUI() {
    // HP bar
    const hpPercent = (this.robot.hp / CONFIG.ROBOT_MAX_HP) * 100;
    this.hpBar.style.width = `${hpPercent}%`;

    // Color based on HP
    if (hpPercent > 50) {
      this.hpBar.style.background = 'linear-gradient(to bottom, #4f4, #2a2)';
    } else if (hpPercent > 25) {
      this.hpBar.style.background = 'linear-gradient(to bottom, #ff4, #aa2)';
    } else {
      this.hpBar.style.background = 'linear-gradient(to bottom, #f44, #a22)';
    }

    // Wave counter
    this.waveCounter.textContent = `Wave: ${this.currentWave}/${CONFIG.TOTAL_WAVES} | Enemies: ${Math.max(0, this.soldiersRemaining)}`;

    // Cooldown bar
    const cooldownPercent = Math.max(0, 1 - this.robot.shockwaveCooldown / CONFIG.ROBOT_SHOCKWAVE_COOLDOWN) * 100;
    this.cooldownBar.style.width = `${cooldownPercent}%`;
  }

  private checkWaveComplete() {
    // Count active soldiers
    const activeSoldiers = this.soldiers.filter(s => s.isActive()).length;

    if (activeSoldiers === 0 && this.soldiersRemaining <= 0 && this.waveDelay <= 0) {
      if (this.currentWave >= CONFIG.TOTAL_WAVES) {
        this.endGame(true);
      } else {
        this.currentWave++;
        this.waveDelay = CONFIG.WAVE_DELAY;
      }
    }
  }

  private endGame(won: boolean) {
    this.gameOver = true;

    this.overlay.classList.remove('hidden');
    this.overlayText.textContent = won ? 'YOU WIN!' : 'GAME OVER';
    this.overlayText.className = won ? 'win' : 'lose';

    if (won) {
      audio.win();
    } else {
      audio.lose();
    }

    document.exitPointerLock();
  }

  private restart() {
    // Clear entities
    for (const soldier of this.soldiers) {
      this.scene.remove(soldier.mesh);
    }
    for (const projectile of this.projectiles) {
      this.scene.remove(projectile.mesh);
    }
    for (const car of this.cars) {
      this.scene.remove(car.mesh);
    }
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
    }

    this.soldiers = [];
    this.projectiles = [];
    this.cars = [];
    this.shockwaves = [];

    // Reset robot
    this.scene.remove(this.robot.mesh);
    this.robot = new Robot();
    this.scene.add(this.robot.mesh);

    // Reset game state
    this.currentWave = 1;
    this.soldiersRemaining = 0;
    this.waveDelay = 0;
    this.gameOver = false;

    // Respawn cars
    this.spawnCars();

    // Hide overlay
    this.overlay.classList.add('hidden');

    // Start first wave
    this.startWave();
  }

  private gameLoop() {
    let lastTime = performance.now();

    const loop = () => {
      try {
        const currentTime = performance.now();
        const dt = Math.min((currentTime - lastTime) / 1000, 0.1); // Cap delta time
        lastTime = currentTime;

        if (!this.gameOver) {
        // Handle wave delay
        if (this.waveDelay > 0) {
          this.waveDelay -= dt;
          if (this.waveDelay <= 0) {
            this.startWave();
          }
        }

        // Update robot
        if (this.input.isLocked()) {
          this.robot.handleInput(this.input, dt);
        }
        this.robot.update(dt);

        // Building collision for robot
        const robotPush = this.city.getBuildingCollisions(
          this.robot.mesh.position.clone().add(new THREE.Vector3(0, CONFIG.ROBOT_HEIGHT * 0.5, 0)),
          CONFIG.ROBOT_WIDTH
        );
        if (robotPush) {
          this.robot.mesh.position.add(robotPush);
          this.robot.velocity.x = 0;
          this.robot.velocity.z = 0;
        }

        // Keep robot in bounds
        const boundLimit = CONFIG.CITY_SIZE * 0.9;
        this.robot.mesh.position.x = Math.max(-boundLimit, Math.min(boundLimit, this.robot.mesh.position.x));
        this.robot.mesh.position.z = Math.max(-boundLimit, Math.min(boundLimit, this.robot.mesh.position.z));

        // Update entities
        this.updateSoldiers(dt);
        this.updateProjectiles(dt);
        this.updateCars(dt);
        this.updateShockwaves(dt);

        // Combat
        this.handleCombat();

        // Check win/lose
        if (!this.robot.isAlive()) {
          this.endGame(false);
        }
        this.checkWaveComplete();
      }

      // Always update camera and UI
      this.updateCamera(dt);
      this.updateUI();

      // Render
      this.renderer.render(this.scene, this.camera);
      } catch (error) {
        console.error('Game loop error:', error);
      }

      requestAnimationFrame(loop);
    };

    loop();
  }
}

// Start the game
try {
  new Game();
} catch (error) {
  console.error('Failed to start game:', error);
  const overlay = document.getElementById('overlay');
  const overlayText = document.getElementById('overlay-text');
  if (overlay && overlayText) {
    overlay.classList.remove('hidden');
    overlayText.textContent = 'Error starting game - check console';
    overlayText.className = 'lose';
  }
}
