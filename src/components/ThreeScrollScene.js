'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function ThreeScrollScene() {
  const mountRef = useRef(null);

  useEffect(() => {
    if (!mountRef.current) return;

    // 1. SCENE SETUP
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030305, 0.0015);

    const camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    // Start camera outside the network
    camera.position.set(0, 0, 150);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x030305, 1);
    mountRef.current.appendChild(renderer.domElement);

    // 2. COMMUNICATION NETWORK (Nodes & Edges)
    const nodeCount = 80;
    const nodes = [];
    const nodeGeometry = new THREE.SphereGeometry(1.5, 16, 16);
    
    // Node material (Glassy dark spheres)
    const nodeMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x8b5cf6, // Purple nodes
      metalness: 0.8,
      roughness: 0.2,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.8,
    });

    const networkGroup = new THREE.Group();
    scene.add(networkGroup);

    // Generate Nodes
    for (let i = 0; i < nodeCount; i++) {
      const mesh = new THREE.Mesh(nodeGeometry, nodeMaterial);
      mesh.position.set(
        (Math.random() - 0.5) * 200,
        (Math.random() - 0.5) * 200,
        (Math.random() - 0.5) * 200
      );
      nodes.push({ mesh, connections: [] });
      networkGroup.add(mesh);
    }

    // Connect close nodes (Edges)
    const lineMaterial = new THREE.LineBasicMaterial({
      color: 0x34d399, // Emerald connections
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending
    });

    const lineGeometry = new THREE.BufferGeometry();
    const linePositions = [];

    for (let i = 0; i < nodeCount; i++) {
      for (let j = i + 1; j < nodeCount; j++) {
        const dist = nodes[i].mesh.position.distanceTo(nodes[j].mesh.position);
        if (dist < 45) { // Connection radius
          nodes[i].connections.push(j);
          nodes[j].connections.push(i);
          linePositions.push(
            nodes[i].mesh.position.x, nodes[i].mesh.position.y, nodes[i].mesh.position.z,
            nodes[j].mesh.position.x, nodes[j].mesh.position.y, nodes[j].mesh.position.z
          );
        }
      }
    }
    
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
    networkGroup.add(lines);

    // 3. DATA PACKETS (Messages flowing between nodes)
    const packetCount = 40;
    const packets = [];
    const packetGeometry = new THREE.SphereGeometry(0.6, 8, 8);
    const packetMaterial = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9, // Blue data packets
      transparent: true,
      opacity: 0.9,
    });

    for (let i = 0; i < packetCount; i++) {
      const packetMesh = new THREE.Mesh(packetGeometry, packetMaterial);
      
      // Add a glow to the packet
      const pointLight = new THREE.PointLight(0x0ea5e9, 1, 15);
      packetMesh.add(pointLight);
      
      networkGroup.add(packetMesh);
      
      // Initialize packet state
      packets.push({
        mesh: packetMesh,
        currentNode: Math.floor(Math.random() * nodeCount),
        targetNode: -1,
        progress: 0,
        speed: 0.01 + Math.random() * 0.02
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
      
      const scrollHeight = container ? container.scrollHeight : document.body.clientHeight;
      const clientHeight = container ? container.clientHeight : window.innerHeight;
      const scrollProgress = Math.max(0, Math.min(1, scrollY / (scrollHeight - clientHeight || 1)));

      // ANIMATE DATA PACKETS (Message Flow)
      packets.forEach(packet => {
        const currentPos = nodes[packet.currentNode].mesh.position;
        
        // Find a new target if none
        if (packet.targetNode === -1) {
          const connections = nodes[packet.currentNode].connections;
          if (connections.length > 0) {
            packet.targetNode = connections[Math.floor(Math.random() * connections.length)];
            packet.progress = 0;
          } else {
            // Dead end, jump somewhere else
            packet.currentNode = Math.floor(Math.random() * nodeCount);
          }
        } else {
          // Move packet
          packet.progress += packet.speed;
          if (packet.progress >= 1.0) {
            packet.currentNode = packet.targetNode;
            packet.targetNode = -1;
            packet.mesh.position.copy(nodes[packet.currentNode].mesh.position);
          } else {
            const targetPos = nodes[packet.targetNode].mesh.position;
            packet.mesh.position.lerpVectors(currentPos, targetPos, packet.progress);
          }
        }
      });

      // SLOW NETWORK ROTATION
      networkGroup.rotation.y = elapsedTime * 0.05;
      networkGroup.rotation.x = elapsedTime * 0.02;

      // CAMERA MOVEMENT BASED ON SCROLL
      // Fly THROUGH the communication network as user scrolls
      camera.position.z = THREE.MathUtils.lerp(150, -50, scrollProgress);
      camera.position.y = THREE.MathUtils.lerp(0, -30, scrollProgress);
      
      // Slight camera shake/float effect for realism
      camera.position.x += Math.sin(elapsedTime * 0.5) * 0.1;
      camera.position.y += Math.cos(elapsedTime * 0.3) * 0.1;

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
      nodeGeometry.dispose();
      nodeMaterial.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
      packetGeometry.dispose();
      packetMaterial.dispose();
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
