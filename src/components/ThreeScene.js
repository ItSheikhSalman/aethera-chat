'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function ThreeScene() {
  const mountRef = useRef(null);

  useEffect(() => {
    if (!mountRef.current) return;

    // SCENE, CAMERA, RENDERER
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#030305', 0.001);

    const camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    // Move camera slightly back
    camera.position.z = 150;
    camera.position.y = 50;
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    mountRef.current.appendChild(renderer.domElement);

    // CREATE P2P MESH NETWORK (Particles + Lines)
    const particleCount = 400;
    const particles = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const velocities = [];

    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 600; // x
      positions[i * 3 + 1] = (Math.random() - 0.5) * 600; // y
      positions[i * 3 + 2] = (Math.random() - 0.5) * 600; // z
      
      velocities.push({
        x: (Math.random() - 0.5) * 0.5,
        y: (Math.random() - 0.5) * 0.5,
        z: (Math.random() - 0.5) * 0.5
      });
    }

    particles.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    // Particle Material (Neon Emerald)
    const pMaterial = new THREE.PointsMaterial({
      color: '#34d399',
      size: 2.5,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending
    });

    const particleSystem = new THREE.Points(particles, pMaterial);
    scene.add(particleSystem);

    // Lines linking nearby particles (The "P2P" connections)
    const lineMaterial = new THREE.LineBasicMaterial({
      color: '#8b5cf6', // Neon Purple
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending
    });

    // Create a large buffer for lines (dynamic)
    const lineGeometry = new THREE.BufferGeometry();
    const maxLines = particleCount * 5;
    const linePositions = new Float32Array(maxLines * 6);
    lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    
    // Set draw range to 0 initially
    lineGeometry.setDrawRange(0, 0);
    const linesMesh = new THREE.LineSegments(lineGeometry, lineMaterial);
    scene.add(linesMesh);

    // MOUSE INTERACTION
    let mouseX = 0;
    let mouseY = 0;
    let targetX = 0;
    let targetY = 0;

    const onDocumentMouseMove = (event) => {
      mouseX = (event.clientX - window.innerWidth / 2) / 2;
      mouseY = (event.clientY - window.innerHeight / 2) / 2;
    };
    window.addEventListener('mousemove', onDocumentMouseMove, false);

    const onWindowResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onWindowResize, false);

    // ANIMATION LOOP
    let animationFrameId;
    const clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);

      // Smooth camera pan based on mouse
      targetX = mouseX * 0.2;
      targetY = mouseY * 0.2;
      
      camera.position.x += (targetX - camera.position.x) * 0.02;
      camera.position.y += (-targetY - camera.position.y) * 0.02;
      camera.lookAt(scene.position);

      // Move particles
      const positionsAttr = particleSystem.geometry.attributes.position;
      
      let vertexpos = 0;
      let lineCount = 0;
      
      for (let i = 0; i < particleCount; i++) {
        let x = positionsAttr.array[i * 3];
        let y = positionsAttr.array[i * 3 + 1];
        let z = positionsAttr.array[i * 3 + 2];
        
        // Update position
        x += velocities[i].x;
        y += velocities[i].y;
        z += velocities[i].z;

        // Bounce off bounds
        if (x < -300 || x > 300) velocities[i].x *= -1;
        if (y < -300 || y > 300) velocities[i].y *= -1;
        if (z < -300 || z > 300) velocities[i].z *= -1;

        positionsAttr.array[i * 3] = x;
        positionsAttr.array[i * 3 + 1] = y;
        positionsAttr.array[i * 3 + 2] = z;

        // Connect nearby particles (P2P Mesh visualization)
        for (let j = i + 1; j < particleCount; j++) {
          const dx = x - positionsAttr.array[j * 3];
          const dy = y - positionsAttr.array[j * 3 + 1];
          const dz = z - positionsAttr.array[j * 3 + 2];
          const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
          
          if (dist < 60 && lineCount < maxLines) {
            linePositions[vertexpos++] = x;
            linePositions[vertexpos++] = y;
            linePositions[vertexpos++] = z;
            
            linePositions[vertexpos++] = positionsAttr.array[j * 3];
            linePositions[vertexpos++] = positionsAttr.array[j * 3 + 1];
            linePositions[vertexpos++] = positionsAttr.array[j * 3 + 2];
            
            lineCount++;
          }
        }
      }
      
      positionsAttr.needsUpdate = true;
      
      linesMesh.geometry.setDrawRange(0, lineCount * 2);
      linesMesh.geometry.attributes.position.needsUpdate = true;

      // Slow rotation of entire scene
      scene.rotation.y += 0.001;
      scene.rotation.x += 0.0005;

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.removeEventListener('mousemove', onDocumentMouseMove);
      window.removeEventListener('resize', onWindowResize);
      cancelAnimationFrame(animationFrameId);
      if (mountRef.current && renderer.domElement) {
        mountRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
      particles.dispose();
      pMaterial.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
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
        pointerEvents: 'none', 
        overflow: 'hidden' 
      }} 
    />
  );
}
