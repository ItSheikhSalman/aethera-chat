'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function ThreeScrollScene() {
  const mountRef = useRef(null);

  useEffect(() => {
    if (!mountRef.current) return;

    // 1. SCENE SETUP
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030305, 0.002);

    const camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    camera.position.z = 20;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x030305, 1);
    mountRef.current.appendChild(renderer.domElement);

    // 2. LIGHTING
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    const pointLight1 = new THREE.PointLight(0x8b5cf6, 2, 50); // Purple
    pointLight1.position.set(10, 10, 10);
    scene.add(pointLight1);

    const pointLight2 = new THREE.PointLight(0x10b981, 2, 50); // Emerald
    pointLight2.position.set(-10, -10, 10);
    scene.add(pointLight2);

    // 3. MAIN 3D OBJECT (The "Quantum Core")
    const geometry = new THREE.IcosahedronGeometry(4, 1);
    
    // Core solid material (Dark glossy glass)
    const material = new THREE.MeshPhysicalMaterial({
      color: 0x050508,
      metalness: 0.9,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      transparent: true,
      opacity: 0.9,
    });
    const core = new THREE.Mesh(geometry, material);
    scene.add(core);

    // Wireframe overlay (Neon)
    const wireframeGeometry = new THREE.WireframeGeometry(geometry);
    const wireframeMaterial = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.4,
    });
    const wireframe = new THREE.LineSegments(wireframeGeometry, wireframeMaterial);
    core.add(wireframe);

    // Particles around the core
    const particleCount = 500;
    const particlesGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      particlePositions[i * 3] = (Math.random() - 0.5) * 40;
      particlePositions[i * 3 + 1] = (Math.random() - 0.5) * 40;
      particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    particlesGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    const particleMaterial = new THREE.PointsMaterial({
      color: 0x8b5cf6,
      size: 0.1,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending
    });
    const particles = new THREE.Points(particlesGeometry, particleMaterial);
    scene.add(particles);

    // 4. SCROLL ANIMATION LOGIC
    let scrollY = 0;
    let targetScroll = 0;
    
    const container = document.querySelector('.app-container');

    const onScroll = () => {
      targetScroll = container ? container.scrollTop : window.scrollY;
    };

    if (container) {
      container.addEventListener('scroll', onScroll, { passive: true });
    } else {
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    // Handle Resize
    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    // 5. RENDER LOOP
    let animationId;
    const clock = new THREE.Clock();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const elapsedTime = clock.getElapsedTime();

      // Smooth scroll interpolation (Lerp)
      scrollY += (targetScroll - scrollY) * 0.05;
      
      // Calculate scroll progress (0 to 1 based on page height)
      const scrollHeight = container ? container.scrollHeight : document.body.clientHeight;
      const clientHeight = container ? container.clientHeight : window.innerHeight;
      const scrollProgress = Math.max(0, Math.min(1, scrollY / (scrollHeight - clientHeight || 1)));

      // ANIMATE CORE BASED ON SCROLL
      // Section 1: Hero (Center, Slow rotation)
      // Section 2: Features (Moves to the right, Scales down)
      // Section 3: Architecture (Moves to the left, Breaks apart visually)
      
      // Base idle animation
      core.rotation.y = elapsedTime * 0.2 + (scrollProgress * Math.PI * 4);
      core.rotation.x = elapsedTime * 0.1 + (scrollProgress * Math.PI * 2);
      
      particles.rotation.y = elapsedTime * 0.05;
      particles.rotation.x = elapsedTime * 0.02;

      // Scroll-based positional animations
      if (scrollProgress < 0.3) {
        // Hero Section
        const t = scrollProgress / 0.3;
        core.position.x = THREE.MathUtils.lerp(0, 6, t);
        core.position.y = THREE.MathUtils.lerp(0, 0, t);
        core.scale.setScalar(THREE.MathUtils.lerp(1, 0.8, t));
        wireframeMaterial.color.setHex(0x34d399); // Emerald
      } else if (scrollProgress >= 0.3 && scrollProgress < 0.6) {
        // Features Section
        const t = (scrollProgress - 0.3) / 0.3;
        core.position.x = THREE.MathUtils.lerp(6, -6, t);
        core.position.y = THREE.MathUtils.lerp(0, 2, t);
        core.scale.setScalar(THREE.MathUtils.lerp(0.8, 1.2, t));
        wireframeMaterial.color.setHex(0x8b5cf6); // Purple
      } else {
        // Bottom Sections
        const t = Math.min((scrollProgress - 0.6) / 0.4, 1.0);
        core.position.x = THREE.MathUtils.lerp(-6, 0, t);
        core.position.y = THREE.MathUtils.lerp(2, -2, t);
        core.scale.setScalar(THREE.MathUtils.lerp(1.2, 1.5, t));
        wireframeMaterial.color.setHex(0x0ea5e9); // Blue
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      if (container) {
        container.removeEventListener('scroll', onScroll);
      } else {
        window.removeEventListener('scroll', onScroll);
      }
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(animationId);
      if (mountRef.current && renderer.domElement) {
        mountRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
      geometry.dispose();
      material.dispose();
      wireframeGeometry.dispose();
      wireframeMaterial.dispose();
      particlesGeometry.dispose();
      particleMaterial.dispose();
    };
  }, []);

  return (
    <div 
      ref={mountRef} 
      style={{ 
        position: 'fixed', 
        top: 0, 
        left: 0, 
        width: '100vw', 
        height: '100vh', 
        zIndex: 0, 
        pointerEvents: 'none' 
      }} 
    />
  );
}
