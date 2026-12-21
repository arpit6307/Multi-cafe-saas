"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";

interface HeroCoffeeCanvasProps {
  variant?: "dark" | "crema";
  className?: string;
}

/**
 * Interactive 3D Food & Cafe Hero Canvas:
 * Renders a sculpted 3D Ceramic Coffee Cup + Saucer with Latte Foam & Steam,
 * a Frosted Glazed Donut with sprinkles, and an Artisan Gourmet Burger
 * with smooth pointer parallax.
 */
export function HeroCoffeeCanvas({
  variant = "dark",
  className = "",
}: HeroCoffeeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0.3, 8.2);

    // Studio Cafe Lighting
    const ambient = new THREE.AmbientLight(
      0xfff3e2,
      variant === "dark" ? 1.05 : 1.25
    );
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffb47a, 2.3);
    keyLight.position.set(4.5, 6, 5.5);
    scene.add(keyLight);

    const warmSpot = new THREE.PointLight(0xea580c, 2.4, 18);
    warmSpot.position.set(-2.5, 2.5, 4);
    scene.add(warmSpot);

    const rimLight = new THREE.DirectionalLight(0xd4a373, 1.35);
    rimLight.position.set(-5, -2, 3);
    scene.add(rimLight);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(res: T): T => {
      disposables.push(res);
      return res;
    };

    const masterGroup = new THREE.Group();
    masterGroup.position.set(variant === "dark" ? 1.45 : 1.65, -0.05, 0);
    scene.add(masterGroup);

    // =========================================================================
    // 1. 3D CERAMIC COFFEE CUP + SAUCER + LATTE ART + RISING STEAM
    // =========================================================================
    const cupGroup = new THREE.Group();
    cupGroup.position.set(0, -0.1, 0.2);
    masterGroup.add(cupGroup);

    const ceramicMat = track(
      new THREE.MeshStandardMaterial({
        color: variant === "dark" ? 0xffffff : 0xfffdf9,
        roughness: 0.22,
        metalness: 0.08,
      })
    );
    const terracottaAccentMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.35,
        metalness: 0.12,
      })
    );
    const espressoMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3b2113,
        roughness: 0.25,
        metalness: 0.1,
      })
    );
    const foamMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf3dfc8,
        roughness: 0.5,
        metalness: 0.02,
      })
    );

    // Saucer plate
    const saucerGeo = track(new THREE.CylinderGeometry(1.42, 0.95, 0.12, 48));
    const saucerMesh = new THREE.Mesh(saucerGeo, ceramicMat);
    saucerMesh.position.y = -0.82;
    cupGroup.add(saucerMesh);

    const saucerRimGeo = track(new THREE.TorusGeometry(1.42, 0.04, 12, 48));
    const saucerRimMesh = new THREE.Mesh(saucerRimGeo, terracottaAccentMat);
    saucerRimMesh.rotation.x = Math.PI / 2;
    saucerRimMesh.position.y = -0.77;
    cupGroup.add(saucerRimMesh);

    // Sculpted mug body
    const cupBodyGeo = track(new THREE.CylinderGeometry(0.95, 0.68, 1.38, 48));
    const cupBodyMesh = new THREE.Mesh(cupBodyGeo, ceramicMat);
    cupBodyMesh.position.y = -0.1;
    cupGroup.add(cupBodyMesh);

    // Mug lip ring
    const cupLipGeo = track(new THREE.TorusGeometry(0.94, 0.045, 12, 48));
    const cupLipMesh = new THREE.Mesh(cupLipGeo, ceramicMat);
    cupLipMesh.rotation.x = Math.PI / 2;
    cupLipMesh.position.y = 0.58;
    cupGroup.add(cupLipMesh);

    // Mug handle
    const handleGeo = track(
      new THREE.TorusGeometry(0.4, 0.085, 16, 32, Math.PI * 1.15)
    );
    const handleMesh = new THREE.Mesh(handleGeo, ceramicMat);
    handleMesh.rotation.z = -Math.PI * 0.56;
    handleMesh.position.set(0.92, -0.02, 0);
    cupGroup.add(handleMesh);

    // Coffee crema liquid + latte swirl rings
    const coffeeTopGeo = track(new THREE.CylinderGeometry(0.87, 0.87, 0.05, 40));
    const coffeeTopMesh = new THREE.Mesh(coffeeTopGeo, espressoMat);
    coffeeTopMesh.position.y = 0.52;
    cupGroup.add(coffeeTopMesh);

    const latteOuterGeo = track(new THREE.TorusGeometry(0.45, 0.06, 12, 36));
    const latteOuterMesh = new THREE.Mesh(latteOuterGeo, foamMat);
    latteOuterMesh.rotation.x = Math.PI / 2;
    latteOuterMesh.position.y = 0.56;
    cupGroup.add(latteOuterMesh);

    const latteCenterGeo = track(new THREE.SphereGeometry(0.14, 16, 12));
    latteCenterGeo.scale(1, 0.35, 1);
    const latteCenterMesh = new THREE.Mesh(latteCenterGeo, foamMat);
    latteCenterMesh.position.y = 0.55;
    cupGroup.add(latteCenterMesh);

    // Rising Steam Puffs
    const steamMat = track(
      new THREE.MeshStandardMaterial({
        color: variant === "dark" ? 0xf8f7f4 : 0xe8e4dc,
        roughness: 0.9,
        transparent: true,
        opacity: variant === "dark" ? 0.42 : 0.34,
      })
    );
    const steamGeo = track(new THREE.SphereGeometry(0.14, 16, 12));
    const steamPuffs: Array<{
      mesh: THREE.Mesh;
      phase: number;
      xBase: number;
      zBase: number;
    }> = [];
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(steamGeo, steamMat);
      cupGroup.add(puff);
      steamPuffs.push({
        mesh: puff,
        phase: (i / 6) * Math.PI * 2,
        xBase: (i % 2 === 0 ? -1 : 1) * 0.18,
        zBase: ((i % 3) - 1) * 0.14,
      });
    }

    // =========================================================================
    // 2. 3D GLAZED FROSTED DONUT + COLORFUL SPRINKLES
    // =========================================================================
    const donutGroup = new THREE.Group();
    donutGroup.position.set(-1.9, 1.05, -0.5);
    masterGroup.add(donutGroup);

    const doughMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe3a869,
        roughness: 0.62,
        metalness: 0.04,
      })
    );
    const icingMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.18,
        metalness: 0.14,
      })
    );
    const donutGeo = track(new THREE.TorusGeometry(0.56, 0.24, 24, 48));
    const donutMesh = new THREE.Mesh(donutGeo, doughMat);
    donutGroup.add(donutMesh);

    const icingGeo = track(new THREE.TorusGeometry(0.57, 0.21, 20, 44));
    const icingMesh = new THREE.Mesh(icingGeo, icingMat);
    icingMesh.position.z = 0.05;
    donutGroup.add(icingMesh);

    const sprinkleColors = [0xf8fafc, 0x10b981, 0xf59e0b, 0xf43f5e];
    const sprinkleGeo = track(new THREE.CapsuleGeometry(0.026, 0.08, 4, 8));
    const sprinkleMats = sprinkleColors.map((col) =>
      track(
        new THREE.MeshStandardMaterial({
          color: col,
          roughness: 0.35,
          metalness: 0.05,
        })
      )
    );
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 0.56 + ((i % 2) - 0.5) * 0.14;
      const sp = new THREE.Mesh(
        sprinkleGeo,
        sprinkleMats[i % sprinkleMats.length]
      );
      sp.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.25);
      sp.rotation.z = a + 0.7;
      donutGroup.add(sp);
    }

    // =========================================================================
    // 3. 3D GOURMET CAFE BURGER / SANDWICH STACK
    // =========================================================================
    const burgerGroup = new THREE.Group();
    burgerGroup.position.set(1.85, -0.75, -0.45);
    masterGroup.add(burgerGroup);

    const bunMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd9934c,
        roughness: 0.52,
        metalness: 0.05,
      })
    );
    const pattyMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x5c2f1b,
        roughness: 0.72,
        metalness: 0.06,
      })
    );
    const cheeseMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf2b738,
        roughness: 0.34,
        metalness: 0.08,
      })
    );
    const lettuceMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        roughness: 0.55,
        metalness: 0.02,
      })
    );

    const bottomBunGeo = track(new THREE.CylinderGeometry(0.62, 0.58, 0.2, 32));
    const bottomBun = new THREE.Mesh(bottomBunGeo, bunMat);
    bottomBun.position.y = -0.25;
    burgerGroup.add(bottomBun);

    const pattyGeo = track(new THREE.CylinderGeometry(0.64, 0.64, 0.18, 32));
    const patty = new THREE.Mesh(pattyGeo, pattyMat);
    patty.position.y = -0.06;
    burgerGroup.add(patty);

    const cheeseGeo = track(new THREE.BoxGeometry(0.95, 0.05, 0.95));
    const cheese = new THREE.Mesh(cheeseGeo, cheeseMat);
    cheese.position.y = 0.06;
    cheese.rotation.y = Math.PI * 0.25;
    burgerGroup.add(cheese);

    const lettuceGeo = track(new THREE.TorusGeometry(0.46, 0.11, 10, 28));
    const lettuce = new THREE.Mesh(lettuceGeo, lettuceMat);
    lettuce.rotation.x = Math.PI / 2;
    lettuce.position.y = 0.14;
    burgerGroup.add(lettuce);

    const topBunGeo = track(
      new THREE.SphereGeometry(0.63, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5)
    );
    const topBun = new THREE.Mesh(topBunGeo, bunMat);
    topBun.position.y = 0.18;
    burgerGroup.add(topBun);

    // Floating warm spice/aroma particles
    const particleCount = 42;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 10;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 5.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 4 - 0.8;
    }
    const particleGeo = track(new THREE.BufferGeometry());
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particleMat = track(
      new THREE.PointsMaterial({
        color: variant === "dark" ? 0xd4a373 : 0xea580c,
        size: 0.06,
        transparent: true,
        opacity: variant === "dark" ? 0.5 : 0.38,
      })
    );
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetX = Math.max(-1, Math.min(1, nx));
      targetY = Math.max(-1, Math.min(1, ny));
    };

    const handleResize = () => {
      if (!container || !renderer) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("resize", handleResize);

    let isVisible = true;
    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    observer.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();

    const renderFrame = () => {
      if (!renderer) return;
      if (isVisible && document.visibilityState === "visible") {
        const t = clock.getElapsedTime();
        currentX += (targetX - currentX) * 0.05;
        currentY += (targetY - currentY) * 0.05;

        masterGroup.rotation.y = currentX * 0.25;
        masterGroup.rotation.x = -currentY * 0.16;

        // Gentle mug float & tilt
        cupGroup.position.y = -0.1 + Math.sin(t * 1.15) * 0.1;
        cupGroup.rotation.y = t * 0.32;
        cupGroup.rotation.z = Math.sin(t * 0.7) * 0.06;

        // Rising steam wisps
        for (const s of steamPuffs) {
          const cycle = ((t * 0.45 + s.phase / (Math.PI * 2)) % 1 + 1) % 1;
          s.mesh.position.set(
            s.xBase + Math.sin(t * 1.8 + s.phase) * 0.1,
            0.72 + cycle * 1.05,
            s.zBase + Math.cos(t * 1.5 + s.phase) * 0.08
          );
          const scale = 0.55 + Math.sin(cycle * Math.PI) * 0.9;
          s.mesh.scale.setScalar(scale);
        }

        // Donut rotation & float
        donutGroup.position.y = 1.05 + Math.cos(t * 1.3) * 0.14;
        donutGroup.rotation.x = 0.45 + Math.sin(t * 0.8) * 0.25;
        donutGroup.rotation.y = t * 0.55;

        // Burger gentle spin & float
        burgerGroup.position.y = -0.75 + Math.sin(t * 1.1 + 1.4) * 0.12;
        burgerGroup.rotation.y = -t * 0.42;
        burgerGroup.rotation.z = Math.cos(t * 0.75) * 0.09;

        particles.rotation.y = t * 0.03 + currentX * 0.06;
        particles.rotation.x = -currentY * 0.04;

        renderer.render(scene, camera);
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    if (prefersReducedMotion) {
      cupGroup.rotation.set(0.18, 0.4, 0);
      donutGroup.rotation.set(0.5, 0.4, 0.2);
      burgerGroup.rotation.set(0.2, -0.4, 0);
      renderer.render(scene, camera);
    } else {
      rafId = window.requestAnimationFrame(renderFrame);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("resize", handleResize);

      for (const item of disposables) {
        item.dispose();
      }

      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, [variant]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    />
  );
}
