import * as THREE from 'three';
import { WARDROBE_COLORS } from '../core/constants';
import { ResourceTracker } from '../core/disposal';
import type { WardrobeState } from '../core/types';

export class SantaRig {
  public readonly root = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly tracker = new ResourceTracker();

  private readonly hatMat: THREE.MeshStandardMaterial;
  private readonly scarfMat: THREE.MeshStandardMaterial;
  private readonly sackMat: THREE.MeshStandardMaterial;
  private readonly sackMesh: THREE.Mesh;

  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private readonly leftArm: THREE.Mesh;
  private readonly rightArm: THREE.Mesh;
  private readonly headGroup = new THREE.Group();

  private throwAnim = 0;

  constructor() {
    this.root.name = 'SantaRig';
    this.root.add(this.bodyGroup);

    this.hatMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: WARDROBE_COLORS.red.hex, roughness: 0.55 }),
    );
    this.scarfMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: WARDROBE_COLORS.red.hex, roughness: 0.65 }),
    );
    this.sackMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: WARDROBE_COLORS.gold.hex, roughness: 0.8 }),
    );

    const coatMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.55 }),
    );
    const whiteTrimMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.85 }),
    );
    const bootMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.7 }),
    );
    const skinMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf7cbb0, roughness: 0.75 }),
    );
    const goldMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.7, roughness: 0.25 }),
    );

    // Legs
    const legGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.16, 0.14, 0.65, 10));
    this.leftLeg = new THREE.Mesh(legGeo, coatMat);
    this.leftLeg.position.set(-0.2, 0.42, 0);
    this.leftLeg.castShadow = true;
    const lBoot = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.26, 0.2, 0.36)), bootMat);
    lBoot.position.set(0, -0.32, 0.08);
    this.leftLeg.add(lBoot);

    this.rightLeg = new THREE.Mesh(legGeo, coatMat);
    this.rightLeg.position.set(0.2, 0.42, 0);
    this.rightLeg.castShadow = true;
    const rBoot = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.26, 0.2, 0.36)), bootMat);
    rBoot.position.set(0, -0.32, 0.08);
    this.rightLeg.add(rBoot);
    this.bodyGroup.add(this.leftLeg, this.rightLeg);

    // Torso (jolly belly)
    const torso = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.SphereGeometry(0.56, 16, 12)),
      coatMat,
    );
    torso.scale.set(1.0, 1.15, 0.96);
    torso.position.y = 1.12;
    torso.castShadow = true;
    this.bodyGroup.add(torso);

    // White fur hem & center stripe
    const hem = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.TorusGeometry(0.5, 0.09, 8, 16)),
      whiteTrimMat,
    );
    hem.rotation.x = Math.PI / 2;
    hem.position.y = 0.68;
    this.bodyGroup.add(hem);

    // Belt + golden buckle
    const belt = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.TorusGeometry(0.55, 0.065, 8, 18)),
      bootMat,
    );
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.05;
    this.bodyGroup.add(belt);

    const buckle = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.24, 0.2, 0.08)), goldMat);
    buckle.position.set(0, 1.05, 0.56);
    this.bodyGroup.add(buckle);

    // Scarf (dynamic color)
    const scarfRing = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.TorusGeometry(0.32, 0.085, 8, 16)),
      this.scarfMat,
    );
    scarfRing.rotation.x = Math.PI / 2;
    scarfRing.position.y = 1.66;
    this.bodyGroup.add(scarfRing);
    const scarfTail = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.BoxGeometry(0.18, 0.52, 0.08)),
      this.scarfMat,
    );
    scarfTail.position.set(0.22, 1.44, 0.34);
    scarfTail.rotation.z = -0.25;
    this.bodyGroup.add(scarfTail);

    // Arms
    const armGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.13, 0.11, 0.72, 10));
    armGeo.translate(0, -0.26, 0);
    const mittenMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x2b2d42, roughness: 0.7 }));

    this.leftArm = new THREE.Mesh(armGeo, coatMat);
    this.leftArm.position.set(-0.62, 1.5, 0);
    this.leftArm.castShadow = true;
    const lm = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.12, 8, 6)), mittenMat);
    lm.position.set(0, -0.62, 0);
    this.leftArm.add(lm);

    this.rightArm = new THREE.Mesh(armGeo, coatMat);
    this.rightArm.position.set(0.62, 1.5, 0);
    this.rightArm.castShadow = true;
    const rm = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.12, 8, 6)), mittenMat);
    rm.position.set(0, -0.62, 0);
    this.rightArm.add(rm);
    this.bodyGroup.add(this.leftArm, this.rightArm);

    // Head group
    this.headGroup.position.set(0, 1.98, 0);
    const head = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.32, 14, 12)), skinMat);
    head.castShadow = true;
    this.headGroup.add(head);

    // Beard & mustache
    const beard = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.ConeGeometry(0.32, 0.45, 10)),
      whiteTrimMat,
    );
    beard.position.set(0, -0.18, 0.22);
    beard.rotation.x = Math.PI * 0.92;
    this.headGroup.add(beard);

    const eyeGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.04, 6, 6));
    const eyeMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0x111111 }));
    for (const sx of [-0.11, 0.11]) {
      const e = new THREE.Mesh(eyeGeo, eyeMat);
      e.position.set(sx, 0.06, 0.28);
      this.headGroup.add(e);
    }

    // Dynamic Hat
    const hatBrim = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.TorusGeometry(0.31, 0.075, 8, 16)),
      whiteTrimMat,
    );
    hatBrim.rotation.x = Math.PI / 2;
    hatBrim.position.y = 0.2;
    this.headGroup.add(hatBrim);

    const hatCone = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.ConeGeometry(0.31, 0.72, 12)),
      this.hatMat,
    );
    hatCone.position.set(0, 0.54, -0.06);
    hatCone.rotation.x = -0.24;
    hatCone.castShadow = true;
    this.headGroup.add(hatCone);

    const pom = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.SphereGeometry(0.095, 8, 6)),
      whiteTrimMat,
    );
    pom.position.set(0, 0.85, -0.2);
    this.headGroup.add(pom);
    this.bodyGroup.add(this.headGroup);

    // Backpack gift sack (visibly shrinks per gift delivered!)
    this.sackMesh = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.SphereGeometry(0.48, 12, 10)),
      this.sackMat,
    );
    this.sackMesh.position.set(0, 1.24, -0.62);
    this.sackMesh.scale.set(0.95, 1.15, 0.88);
    this.sackMesh.castShadow = true;
    this.bodyGroup.add(this.sackMesh);

    // Subtle soft ground shadow blob
    const shadowBlob = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.CircleGeometry(0.68, 16)),
      this.tracker.trackMaterial(
        new THREE.MeshBasicMaterial({ color: 0x0a1426, transparent: true, opacity: 0.26, depthWrite: false }),
      ),
    );
    shadowBlob.rotation.x = -Math.PI / 2;
    shadowBlob.position.y = 0.04;
    this.root.add(shadowBlob);
  }

  public applyWardrobe(wardrobe: WardrobeState): void {
    this.hatMat.color.setHex(WARDROBE_COLORS[wardrobe.hat].hex);
    this.scarfMat.color.setHex(WARDROBE_COLORS[wardrobe.scarf].hex);
    this.sackMat.color.setHex(WARDROBE_COLORS[wardrobe.sack].hex);
  }

  public setGiftsRemaining(remaining: number, total: number): void {
    const frac = Math.max(0, remaining / Math.max(1, total));
    if (frac <= 0.001) {
      this.sackMesh.scale.set(0.26, 0.24, 0.22);
      this.sackMesh.position.z = -0.45;
    } else {
      const s = 0.42 + frac * 0.65;
      this.sackMesh.scale.set(s * 0.95, s * 1.15, s * 0.88);
      this.sackMesh.position.z = -0.45 - frac * 0.2;
    }
  }

  public triggerThrowAnim(): void {
    this.throwAnim = 0.35;
  }

  public update(
    dt: number,
    elapsed: number,
    speed: number,
    isCrouching: boolean,
    isSitting: boolean,
    isGrounded: boolean,
  ): void {
    const moving = speed > 0.3 && isGrounded && !isSitting;
    const cycle = moving ? elapsed * (6.5 + speed * 0.65) : elapsed * 1.8;

    // Seated: legs rest on the seat and point forward; the sack is hidden so it doesn't clip the backrest
    this.sackMesh.visible = !isSitting;
    for (const leg of [this.leftLeg, this.rightLeg]) {
      leg.position.y = isSitting ? 0.62 : 0.42;
      leg.position.z = isSitting ? 0.42 : 0;
    }

    if (isSitting) {
      this.bodyGroup.position.y = 0.04;
      this.leftLeg.rotation.x = -1.45;
      this.rightLeg.rotation.x = -1.45;
      this.leftArm.rotation.x = -0.25;
      this.rightArm.rotation.x = -0.25;
    } else if (isCrouching) {
      this.bodyGroup.position.y = -0.34;
      this.leftLeg.rotation.x = moving ? Math.sin(cycle) * 0.45 : -0.4;
      this.rightLeg.rotation.x = moving ? -Math.sin(cycle) * 0.45 : -0.4;
      this.leftArm.rotation.x = moving ? -Math.sin(cycle) * 0.35 : 0.2;
      this.rightArm.rotation.x = moving ? Math.sin(cycle) * 0.35 : 0.2;
    } else {
      this.bodyGroup.position.y = moving ? Math.abs(Math.sin(cycle)) * 0.08 : Math.sin(cycle) * 0.02;
      this.leftLeg.rotation.x = moving ? Math.sin(cycle) * 0.62 : 0;
      this.rightLeg.rotation.x = moving ? -Math.sin(cycle) * 0.62 : 0;
      this.leftArm.rotation.x = moving ? -Math.sin(cycle) * 0.55 : 0;
      this.rightArm.rotation.x = moving ? Math.sin(cycle) * 0.55 : 0;
    }

    if (this.throwAnim > 0) {
      this.throwAnim -= dt;
      this.rightArm.rotation.x = -1.65;
    }

    this.bodyGroup.scale.y = isCrouching ? 0.8 : 1;
    this.headGroup.rotation.y = Math.sin(elapsed * 0.9) * 0.08;
  }

  public dispose(): void {
    this.tracker.disposeAll();
  }
}

