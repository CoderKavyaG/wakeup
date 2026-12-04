"use client";

import { useEffect, useRef, useState } from "react";

export type PrismFocusNode = "projects" | "machine" | "ai" | null;

function buildStudioEnvironment(
  THREE: typeof import("three"),
  renderer: import("three").WebGLRenderer
): import("three").Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1f2421);

  const softboxMatWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.9, 5.6) });
  const softboxMatCool = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 4.4, 4.1) });
  const softboxMatMint = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 4.5, 3.2) });

  const overheadStrip = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.2), softboxMatWarm);
  overheadStrip.position.set(2.5, 6, 3.5);
  overheadStrip.lookAt(0, 0, 0);

  const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 7), softboxMatCool);
  leftStrip.position.set(-6, 1.5, 2.5);
  leftStrip.lookAt(0, 0, 0);

  const mintBounce = new THREE.Mesh(new THREE.PlaneGeometry(5, 3), softboxMatMint);
  mintBounce.position.set(0, -5.5, 1.5);
  mintBounce.lookAt(0, 0, 0);

  const rightRim = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 6), softboxMatWarm);
  rightRim.position.set(6, 2.0, -3.0);
  rightRim.lookAt(0, 0, 0);

  envScene.add(overheadStrip, leftStrip, mintBounce, rightRim);
  const rt = pmrem.fromScene(envScene, 0.025);

  overheadStrip.geometry.dispose();
  leftStrip.geometry.dispose();
  mintBounce.geometry.dispose();
  rightRim.geometry.dispose();
  softboxMatWarm.dispose();
  softboxMatCool.dispose();
  softboxMatMint.dispose();
  pmrem.dispose();

  return rt.texture;
}

/**
 * Guaranteed instant-first-paint optical prism visual (AVIF + WebP).
 * Eliminates any blank slot or layout shift before/without WebGL.
 */
export function PrismPoster({
  activeNode,
  className = "",
}: {
  activeNode: PrismFocusNode;
  className?: string;
}) {
  const isLit = activeNode !== null;
  return (
    <div
      className={`relative flex h-full w-full items-center justify-center select-none ${className}`}
      aria-label="Wakeup optical workspace prism"
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-[10%] rounded-full blur-2xl transition-opacity duration-300 ${
          isLit ? "bg-[#10B57E]/25 opacity-100" : "bg-[#10B57E]/12 opacity-80"
        }`}
      />
      <picture className="relative block h-full w-full">
        <source srcSet="/images/prism-poster.avif" type="image/avif" />
        <source srcSet="/images/prism-poster.webp" type="image/webp" />
        <img
          src="/images/prism-poster.webp"
          alt="Wakeup 3D optical glass prism uniting projects, local machine, and optional AI"
          width={640}
          height={640}
          decoding="sync"
          fetchPriority="high"
          draggable={false}
          className={`h-full w-full object-contain transition-transform duration-300 ${
            activeNode === "projects"
              ? "-rotate-2 scale-[1.02]"
              : activeNode === "machine"
              ? "rotate-1 scale-[1.02]"
              : activeNode === "ai"
              ? "rotate-2 scale-[1.02]"
              : "rotate-0 scale-100"
          }`}
        />
      </picture>
    </div>
  );
}

export function StaticPrismFallback({ activeNode }: { activeNode: PrismFocusNode }) {
  return <PrismPoster activeNode={activeNode} />;
}

export function PrismCanvasStage({ activeNode }: { activeNode: PrismFocusNode }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeNodeRef = useRef<PrismFocusNode>(activeNode);
  const [modelFailed, setModelFailed] = useState(false);
  const [modelReady, setModelReady] = useState(false);

  useEffect(() => {
    activeNodeRef.current = activeNode;
  }, [activeNode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData =
      typeof navigator !== "undefined" &&
      Boolean((navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData);

    // Guarantee fast first paint without burning battery/bandwidth when user wants reduced motion or data saver
    if (prefersReduced || saveData) {
      return;
    }

    let disposed = false;
    let cleanupWebGL: (() => void) | null = null;
    let idleTimer: number | null = null;

    const bootWebGL = async () => {
      if (disposed || !canvasRef.current) return;
      const targetCanvas = canvasRef.current;

      const isMobileViewport = window.innerWidth < 768;

      let THREE: typeof import("three");
      let GLTFLoader: typeof import("three/addons/loaders/GLTFLoader.js").GLTFLoader;
      try {
        [THREE, { GLTFLoader }] = await Promise.all([
          import("three"),
          import("three/addons/loaders/GLTFLoader.js"),
        ]);
      } catch {
        if (!disposed) setModelFailed(true);
        return;
      }

      if (disposed) return;

      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          canvas: targetCanvas,
          antialias: true,
          alpha: true,
          powerPreference: isMobileViewport ? "default" : "high-performance",
        });
      } catch {
        if (!disposed) setModelFailed(true);
        return;
      }

      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, isMobileViewport ? 1.65 : 2)
      );
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
      camera.position.set(0.3, 0.26, 8.0);
      camera.lookAt(0, -0.02, 0);

      const envTexture = buildStudioEnvironment(THREE, renderer);
      scene.environment = envTexture;

      const keyLight = new THREE.DirectionalLight(0xfffef8, 2.2);
      keyLight.position.set(3.5, 5.5, 4.5);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xc9f4e4, 1.4);
      rimLight.position.set(-4.5, 2.0, -3.5);
      scene.add(rimLight);

      const mintInternalLight = new THREE.PointLight(0x10b57e, 2.6, 5.5, 1.7);
      mintInternalLight.position.set(0, -0.05, 0.15);
      scene.add(mintInternalLight);

      const assemblyRoot = new THREE.Group();
      scene.add(assemblyRoot);

      const texLoader = new THREE.TextureLoader();
      const causticTex = texLoader.load("/textures/prism-caustic.png");
      const floorMat = new THREE.MeshBasicMaterial({
        map: causticTex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const floorPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 2.8), floorMat);
      floorPlane.rotation.x = -Math.PI / 2;
      floorPlane.position.set(0, -1.96, 0);
      scene.add(floorPlane);

      const matCeramic = new THREE.MeshPhysicalMaterial({
        color: 0xebe7de,
        roughness: 0.28,
        metalness: 0.08,
        clearcoat: isMobileViewport ? 0.2 : 0.35,
        clearcoatRoughness: 0.16,
        envMapIntensity: 1.35,
      });
      const matTitanium = new THREE.MeshStandardMaterial({
        color: 0x363a37,
        roughness: 0.22,
        metalness: 0.85,
        envMapIntensity: 1.55,
      });
      const matCondenser = new THREE.MeshPhysicalMaterial({
        color: 0xf4f2eb,
        roughness: 0.2,
        metalness: 0.06,
        clearcoat: isMobileViewport ? 0.5 : 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.45,
      });
      // Lower shader pass complexity on mobile phones by avoiding multi-pass transmission dispersion
      const matDispersionPrism = isMobileViewport
        ? new THREE.MeshPhysicalMaterial({
            color: 0xdff8ee,
            transparent: true,
            opacity: 0.56,
            roughness: 0.06,
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.04,
            envMapIntensity: 2.0,
          })
        : new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            transmission: 0.96,
            transparent: true,
            roughness: 0.02,
            ior: 1.54,
            dispersion: 3.0,
            thickness: 2.0,
            specularIntensity: 1.0,
            clearcoat: 1.0,
            clearcoatRoughness: 0.02,
            attenuationColor: new THREE.Color(0x8be6c5),
            attenuationDistance: 2.2,
            envMapIntensity: 2.3,
          });
      const matMintCore = new THREE.MeshPhysicalMaterial({
        color: 0x0ea472,
        emissive: new THREE.Color(0x109a6b),
        emissiveIntensity: 0.55,
        roughness: 0.14,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.8,
      });

      const parts: Record<string, import("three").Object3D> = {};
      const gltfResources: Array<{ dispose: () => void }> = [];
      let loadedModel: import("three").Group | null = null;

      const loader = new GLTFLoader();
      loader.load(
        "/models/wakeup-prism.glb",
        (gltf) => {
          if (disposed) {
            gltf.scene.traverse((obj) => {
              if (obj instanceof THREE.Mesh) obj.geometry.dispose();
            });
            return;
          }
          loadedModel = gltf.scene;
          loadedModel.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            gltfResources.push(obj.geometry);
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => gltfResources.push(m));
            } else if (obj.material) {
              gltfResources.push(obj.material);
            }
            parts[obj.name] = obj;
            if (obj.name === "HousingFrame") obj.material = matCeramic;
            else if (obj.name === "TitaniumCollar") obj.material = matTitanium;
            else if (obj.name === "CondenserLens") obj.material = matCondenser;
            else if (obj.name === "PrimaryDispersionPrism") obj.material = matDispersionPrism;
            else if (obj.name === "MintRefractionBlade") obj.material = matMintCore;
          });
          assemblyRoot.add(loadedModel);
          setModelReady(true);
        },
        undefined,
        () => {
          if (!disposed) setModelFailed(true);
        }
      );

      const handleResize = () => {
        const rect = targetCanvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        camera.aspect = rect.width / rect.height;
        camera.position.z = 8.0;
        camera.updateProjectionMatrix();
        renderer.setSize(rect.width, rect.height, false);
      };
      handleResize();
      window.addEventListener("resize", handleResize);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setModelFailed(true);
      };
      targetCanvas.addEventListener("webglcontextlost", handleContextLost);

      let pointerX = 0;
      let pointerY = 0;
      let tiltX = 0.14;
      let tiltY = -0.28;
      let isInViewport = true;

      const handlePointerMove = (e: PointerEvent) => {
        pointerX = (e.clientX / window.innerWidth) * 2 - 1;
        pointerY = (e.clientY / window.innerHeight) * 2 - 1;
      };
      if (!isMobileViewport) {
        window.addEventListener("pointermove", handlePointerMove, { passive: true });
      }

      let frameId = 0;
      const startTime = performance.now();
      const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
      const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

      const stopLoop = () => {
        if (frameId) {
          cancelAnimationFrame(frameId);
          frameId = 0;
        }
      };

      const startLoop = () => {
        if (disposed || frameId || !isInViewport || document.hidden) return;
        const animate = (now: number) => {
          if (disposed || !isInViewport || document.hidden) {
            frameId = 0;
            return;
          }
          frameId = requestAnimationFrame(animate);
          const elapsed = (now - startTime) / 1000;

          if (loadedModel) {
            const tSeat = easeOut(clamp01(elapsed / 1.3));
            const housing = parts["HousingFrame"];
            const prism = parts["PrimaryDispersionPrism"];
            const lens = parts["CondenserLens"];
            if (housing) housing.position.z = THREE.MathUtils.lerp(-0.35, -0.04, tSeat);
            if (lens) lens.position.z = THREE.MathUtils.lerp(0.15, -0.1, tSeat);
            if (prism) prism.position.z = THREE.MathUtils.lerp(0.65, 0.22, tSeat);
          }

          const hovered = activeNodeRef.current;
          const nodeBiasY =
            hovered === "projects" ? -0.22 : hovered === "machine" ? 0.04 : hovered === "ai" ? 0.24 : 0;
          const nodeBiasX =
            hovered === "projects" ? -0.1 : hovered === "machine" ? 0.14 : 0;

          const targetX = 0.14 + pointerY * 0.16 + nodeBiasX;
          const targetY = -0.28 + pointerX * 0.26 + nodeBiasY;
          tiltX += (targetX - tiltX) * 0.05;
          tiltY += (targetY - tiltY) * 0.05;

          assemblyRoot.rotation.x = tiltX + Math.sin(elapsed * 0.6) * 0.018;
          assemblyRoot.rotation.y = tiltY + Math.sin(elapsed * 0.38) * 0.055;
          assemblyRoot.position.y = Math.sin(elapsed * 0.75) * 0.035;

          floorPlane.position.x = assemblyRoot.rotation.y * 0.35;
          floorMat.opacity = hovered ? 0.98 : 0.85;
          matMintCore.emissiveIntensity = hovered ? 1.15 : 0.65;
          mintInternalLight.intensity = hovered ? 3.4 : 2.5;

          keyLight.position.x = 3.5 + pointerX * 1.6;
          keyLight.position.y = 5.5 - pointerY * 1.1;

          renderer.render(scene, camera);
        };
        frameId = requestAnimationFrame(animate);
      };

      const handleVisibility = () => {
        if (document.hidden) stopLoop();
        else startLoop();
      };
      document.addEventListener("visibilitychange", handleVisibility);

      let observer: IntersectionObserver | null = null;
      if (typeof IntersectionObserver !== "undefined") {
        observer = new IntersectionObserver(
          (entries) => {
            isInViewport = entries.some((entry) => entry.isIntersecting);
            if (isInViewport) startLoop();
            else stopLoop();
          },
          { threshold: 0.05 }
        );
        observer.observe(targetCanvas);
      }

      startLoop();

      cleanupWebGL = () => {
        stopLoop();
        observer?.disconnect();
        document.removeEventListener("visibilitychange", handleVisibility);
        window.removeEventListener("resize", handleResize);
        if (!isMobileViewport) {
          window.removeEventListener("pointermove", handlePointerMove);
        }
        targetCanvas.removeEventListener("webglcontextlost", handleContextLost);
        for (const res of gltfResources) {
          try {
            res.dispose();
          } catch {}
        }
        envTexture.dispose();
        causticTex.dispose();
        floorPlane.geometry.dispose();
        floorMat.dispose();
        matCeramic.dispose();
        matTitanium.dispose();
        matCondenser.dispose();
        matDispersionPrism.dispose();
        matMintCore.dispose();
        renderer.dispose();
      };
    };

    // Paint the instant poster first; progressively enhance with 3D GLB when browser is ready
    const delayMs = window.innerWidth < 768 ? 160 : 0;
    idleTimer = window.setTimeout(() => {
      void bootWebGL();
    }, delayMs);

    return () => {
      disposed = true;
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      cleanupWebGL?.();
    };
  }, []);

  if (modelFailed) {
    return <PrismPoster activeNode={activeNode} />;
  }

  return (
    <div className="relative h-full w-full">
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${
          modelReady ? "opacity-0" : "opacity-100"
        }`}
      >
        <PrismPoster activeNode={activeNode} />
      </div>
      <canvas
        ref={canvasRef}
        aria-label="Sculpted 3D optical glass prism"
        className={`relative h-full w-full cursor-grab active:cursor-grabbing transition-opacity duration-500 ${
          modelReady ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}
