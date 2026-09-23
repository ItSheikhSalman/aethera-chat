'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function ThreeScrollScene() {
  const mountRef = useRef(null);

  useEffect(() => {
    if (!mountRef.current) return;

    // 1. SCENE SETUP
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030305, 0.015);

    const camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    camera.position.z = 30;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x030305, 1);
    mountRef.current.appendChild(renderer.domElement);

    // 2. LIGHTING
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dirLight.position.set(10, 20, 10);
    scene.add(dirLight);

    const purpleLight = new THREE.PointLight(0x8b5cf6, 3, 50);
    purpleLight.position.set(-10, -10, 10);
    scene.add(purpleLight);

    const emeraldLight = new THREE.PointLight(0x34d399, 2, 50);
    emeraldLight.position.set(10, 10, -10);
    scene.add(emeraldLight);

    // 3. COMMUNICATION THEME: FLOATING GLASS CHAT BUBBLES
    const bubblesGroup = new THREE.Group();
    scene.add(bubblesGroup);

    // Create a generic chat bubble shape using ExtrudeGeometry
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(4, 0);
    shape.quadraticCurveTo(5, 0, 5, 1);
    shape.lineTo(5, 3);
    shape.quadraticCurveTo(5, 4, 4, 4);
    shape.lineTo(1, 4);
    shape.quadraticCurveTo(0, 4, 0, 3);
    shape.lineTo(0, 1);
    // Tail
    shape.lineTo(-1, 0);
    shape.lineTo(0, 0.5);
    shape.lineTo(0, 0);

    const extrudeSettings = {
      steps: 1,
      depth: 0.5,
      bevelEnabled: true,
      bevelThickness: 0.2,
      bevelSize: 0.2,
      bevelSegments: 3
    };

    const bubbleGeometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);

    // Premium Frosted Glass Material
    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x11111a,
      metalness: 0.2,
      roughness: 0.1,
      transmission: 0.9, // glass effect
      ior: 1.5,
      thickness: 0.5,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      side: THREE.DoubleSide
    });

    const bubbleCount = 20;
    const bubbles = [];

    for (let i = 0; i < bubbleCount; i++) {
      const mesh = new THREE.Mesh(bubbleGeometry, glassMaterial);
      
      // Random positions
      mesh.position.set(
        (Math.random() - 0.5) * 40,
        (Math.random() - 0.5) * 40 - 10,
        (Math.random() - 0.5) * 20 - 5
      );
      
      // Random rotations
      mesh.rotation.set(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      );
      
      const scale = 0.5 + Math.random() * 0.8;
      mesh.scale.set(scale, scale, scale);

      bubblesGroup.add(mesh);
      
      bubbles.push({
        mesh,
        speedY: 0.02 + Math.random() * 0.03,
        rotSpeedX: (Math.random() - 0.5) * 0.01,
        rotSpeedY: (Math.random() - 0.5) * 0.01,
      });
    }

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
      
      scrollY += (targetScroll - scrollY) * 0.05;
      
      const scrollHeight = container ? container.scrollHeight : document.body.clientHeight;
      const clientHeight = container ? container.clientHeight : window.innerHeight;
      const scrollProgress = Math.max(0, Math.min(1, scrollY / (scrollHeight - clientHeight || 1)));

      // Gently float bubbles upwards
      bubbles.forEach(bubble => {
        bubble.mesh.position.y += bubble.speedY;
        bubble.mesh.rotation.x += bubble.rotSpeedX;
        bubble.mesh.rotation.y += bubble.rotSpeedY;
        
        // Reset if they float too high
        if (bubble.mesh.position.y > 25) {
          bubble.mesh.position.y = -25;
          bubble.mesh.position.x = (Math.random() - 0.5) * 40;
        }
      });

      // Move camera slightly based on scroll to create parallax
      camera.position.y = THREE.MathUtils.lerp(0, -10, scrollProgress);
      bubblesGroup.rotation.y = THREE.MathUtils.lerp(0, Math.PI / 4, scrollProgress);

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
      bubbleGeometry.dispose();
      glassMaterial.dispose();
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
