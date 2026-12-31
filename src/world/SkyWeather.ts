import * as THREE from 'three';

export class SkyWeather {
  public readonly group = new THREE.Group();
  public isNight = true;
  public isStorm = false;

  private readonly scene: THREE.Scene;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly stars: THREE.Points;
  private readonly auroraGroup = new THREE.Group();
  private readonly auroraMats: THREE.MeshBasicMaterial[] = [];
  private readonly snowPoints: THREE.Points;
  private readonly snowPositions: Float32Array;
  private readonly snowSpeeds: Float32Array;
  private readonly maxSnow = 2800;
  private activeSnow = 2800;
  private fogScale = 1;

  private stormCycleTimer = 28;
  private stormDuration = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group.name = 'SkyWeather';

    this.fog = new THREE.FogExp2(0x10203a, 0.0068);
    scene.fog = this.fog;
    scene.background = new THREE.Color(0x0c1a30);

    // Hemisphere fill light
    this.hemiLight = new THREE.HemisphereLight(0x88b4e6, 0x2c3b52, 0.85);
    this.group.add(this.hemiLight);

    // Sun / Moon directional light
    this.sunLight = new THREE.DirectionalLight(0xcbe0ff, 1.5);
    this.sunLight.position.set(42, 68, 36);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 200;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.group.add(this.sunLight);

    // Night stars
    const starCount = 480;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 90 + Math.random() * 95;
      starPos[i * 3] = Math.cos(a) * r;
      starPos[i * 3 + 1] = 28 + Math.random() * 75;
      starPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.0,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.group.add(this.stars);

    // Soft Northern Lights (Aurora Borealis) curtains visible in Night mode
    const auroraColors = [0x38f9d7, 0x43e97b, 0x7c5cff];
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.PlaneGeometry(165 + i * 24, 28 + i * 5, 24, 4);
      const pos = geo.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const px = pos.getX(v);
        pos.setZ(v, Math.sin(px * 0.045 + i * 1.6) * 14 + Math.cos(px * 0.02) * 8);
      }
      geo.computeVertexNormals();
      const mat = new THREE.MeshBasicMaterial({
        color: auroraColors[i],
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const curtain = new THREE.Mesh(geo, mat);
      curtain.position.set((i - 1) * 28, 46 + i * 7, -85 - i * 12);
      curtain.rotation.x = 0.28;
      curtain.rotation.y = (i - 1) * 0.22;
      this.auroraMats.push(mat);
      this.auroraGroup.add(curtain);
    }
    this.group.add(this.auroraGroup);

    // Snowfall particles
    this.snowPositions = new Float32Array(this.maxSnow * 3);
    this.snowSpeeds = new Float32Array(this.maxSnow);
    for (let i = 0; i < this.maxSnow; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 140;
      this.snowPositions[i * 3 + 1] = Math.random() * 44;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 140;
      this.snowSpeeds[i] = 2.6 + Math.random() * 2.8;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    snowGeo.setDrawRange(0, this.activeSnow);
    const snowMat = new THREE.PointsMaterial({
      color: 0xf4f9ff,
      size: 0.32,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.group.add(this.snowPoints);

    this.applyAtmosphere();
  }

  public setNight(isNight: boolean): void {
    this.isNight = isNight;
    this.applyAtmosphere();
  }

  public toggleNight(): boolean {
    this.isNight = !this.isNight;
    this.applyAtmosphere();
    return this.isNight;
  }

  public applyGraphicsPreset(snowCount: number, shadowMapSize: number, shadowsEnabled: boolean, fogScale: number): void {
    this.activeSnow = Math.max(200, Math.min(this.maxSnow, snowCount));
    this.snowPoints.geometry.setDrawRange(0, this.activeSnow);
    this.sunLight.castShadow = shadowsEnabled;
    if (this.sunLight.shadow.mapSize.x !== shadowMapSize) {
      this.sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.fogScale = fogScale;
    this.applyAtmosphere();
  }

  private zoomOutBlend = 0;

  public setZoomBlend(zoomT: number): void {
    this.zoomOutBlend = Math.max(0, Math.min(1, zoomT));
    this.applyAtmosphere();
  }

  private applyAtmosphere(): void {
    const z = this.zoomOutBlend;
    if (this.isNight) {
      // Gently deepen & shift sky toward rich indigo-teal when zoomed out in Night mode
      const baseColor = new THREE.Color(this.isStorm ? 0x16243b : 0x0b172c);
      const farColor = new THREE.Color(this.isStorm ? 0x1b2d4a : 0x081a30);
      this.scene.background = baseColor.lerp(farColor, z);
      this.fog.color.setHex(this.isStorm ? 0x1a2c48 : 0x10203a);
      // Slightly lift fog density at far zoom so distant roof lights stay sparkling
      this.fog.density = (this.isStorm ? 0.0115 : 0.0064) * (1 - z * 0.34) * this.fogScale;
      this.sunLight.color.setHex(0xb8d4ff);
      this.sunLight.intensity = (this.isStorm ? 0.95 : 1.35) + z * 0.28;
      this.hemiLight.color.setHex(0x6e9ed4);
      this.hemiLight.groundColor.setHex(0x1f2d45);
      this.hemiLight.intensity = (this.isStorm ? 0.72 : 0.9) + z * 0.16;
      this.stars.visible = !this.isStorm;
      this.auroraGroup.visible = !this.isStorm;
      const auroraStrength = (0.09 + z * 0.18) * (this.isStorm ? 0.3 : 1);
      for (let i = 0; i < this.auroraMats.length; i++) {
        this.auroraMats[i].opacity = auroraStrength * (1 - i * 0.15);
      }
    } else {
      this.scene.background = new THREE.Color(this.isStorm ? 0x9cb2c9 : 0x98c9f0);
      this.fog.color.setHex(this.isStorm ? 0xb4c7db : 0xcce4f7);
      this.fog.density = (this.isStorm ? 0.0105 : 0.0042) * (1 - z * 0.28) * this.fogScale;
      this.sunLight.color.setHex(0xfff5e4);
      this.sunLight.intensity = this.isStorm ? 1.25 : 2.15;
      this.hemiLight.color.setHex(0xd4ecff);
      this.hemiLight.groundColor.setHex(0x6f859c);
      this.hemiLight.intensity = 1.05;
      this.stars.visible = false;
      this.auroraGroup.visible = false;
    }
    (this.snowPoints.material as THREE.PointsMaterial).size = this.isStorm ? 0.44 : 0.32;
  }

  public update(dt: number, elapsed: number, focusX: number, focusZ: number): { stormChanged: boolean } {
    if (this.auroraGroup.visible) {
      this.auroraGroup.position.x = Math.sin(elapsed * 0.18) * 14;
      for (let i = 0; i < this.auroraMats.length; i++) {
        const shimmer = 0.78 + 0.22 * Math.sin(elapsed * 0.9 + i * 2.1);
        const base = (0.09 + this.zoomOutBlend * 0.18) * (1 - i * 0.15);
        this.auroraMats[i].opacity = base * shimmer;
      }
    }
    let stormChanged = false;
    if (this.isStorm) {
      this.stormDuration -= dt;
      if (this.stormDuration <= 0) {
        this.isStorm = false;
        this.stormCycleTimer = 38 + Math.random() * 18;
        this.applyAtmosphere();
        stormChanged = true;
      }
    } else {
      this.stormCycleTimer -= dt;
      if (this.stormCycleTimer <= 0) {
        this.isStorm = true;
        this.stormDuration = 16;
        this.applyAtmosphere();
        stormChanged = true;
      }
    }

    const windX = this.isStorm ? 9.5 + Math.sin(elapsed * 1.8) * 3.0 : 1.0 + Math.sin(elapsed * 0.5) * 0.5;
    const windZ = this.isStorm ? 4.2 : 0.4;
    const fallMult = this.isStorm ? 2.15 : 1.0;

    for (let i = 0; i < this.activeSnow; i++) {
      const idx = i * 3;
      this.snowPositions[idx] += windX * dt;
      this.snowPositions[idx + 1] -= this.snowSpeeds[i] * fallMult * dt;
      this.snowPositions[idx + 2] += windZ * dt;

      if (this.snowPositions[idx + 1] < 0) {
        this.snowPositions[idx + 1] = 38 + Math.random() * 8;
        this.snowPositions[idx] = focusX + (Math.random() - 0.5) * 130;
        this.snowPositions[idx + 2] = focusZ + (Math.random() - 0.5) * 130;
      }
      if (this.snowPositions[idx] - focusX > 70) this.snowPositions[idx] -= 140;
      if (this.snowPositions[idx] - focusX < -70) this.snowPositions[idx] += 140;
      if (this.snowPositions[idx + 2] - focusZ > 70) this.snowPositions[idx + 2] -= 140;
      if (this.snowPositions[idx + 2] - focusZ < -70) this.snowPositions[idx + 2] += 140;
    }

    (this.snowPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    return { stormChanged };
  }

  public dispose(): void {
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
    for (const child of this.auroraGroup.children) {
      const m = child as THREE.Mesh;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.snowPoints.geometry.dispose();
    (this.snowPoints.material as THREE.Material).dispose();
  }
}

