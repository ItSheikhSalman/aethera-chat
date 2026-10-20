'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Professional background: an encrypted peer-to-peer network constellation.
 * - Glowing nodes (peers) connected by distance-faded links (encrypted channels)
 * - Data "pulses" travel along the links to imply live, secure traffic
 * - Calm parallax driven by page scroll + subtle mouse influence
 * - Caps pixel ratio, pauses when the tab is hidden, and respects
 *   prefers-reduced-motion for accessibility + battery.
 */
export default function ThreeScrollScene() {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ---- Theme-aware brand palette -----------------------------------------
    // The landing/status background flips with [data-theme]; this canvas must
    // flip too or its opaque dark clear color paints over the light page.
    // Dark = additive blending on near-black. Light = normal blending on a
    // transparent clear (so the page's light bg shows through) with darker,
    // saturated node/link colors that read against white.
    const readTheme = () =>
      document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

    const PALETTES = {
      dark: {
        violet: 0x10b981, green: 0x34d399, cyan: 0x52525b,
        bg: 0x09090b, clearAlpha: 1, blending: THREE.AdditiveBlending,
        nodeOpacity: 0.8, linkOpacity: 0.3,
      },
      light: {
        violet: 0x059669, green: 0x10b981, cyan: 0x71717a,
        bg: 0xffffff, clearAlpha: 0, blending: THREE.NormalBlending,
        nodeOpacity: 0.7, linkOpacity: 0.4,
      },
    };

    let theme = readTheme();
    let pal = PALETTES[theme];
    const VIOLET = new THREE.Color(pal.violet);
    const GREEN = new THREE.Color(pal.green);
    const CYAN = new THREE.Color(pal.cyan);

    // ---- Scene / camera / renderer ----------------------------------------
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(pal.bg, 0.022);

    const camera = new THREE.PerspectiveCamera(
      50,
      window.innerWidth / window.innerHeight,
      0.1,
      500
    );
    camera.position.set(0, 0, 42);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(pal.bg, pal.clearAlpha);
    mount.appendChild(renderer.domElement);

    // ---- Soft round sprite for glowing points ------------------------------
    const makeGlowTexture = () => {
      const size = 128;
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const ctx = cv.getContext('2d');
      const g = ctx.createRadialGradient(
        size / 2, size / 2, 0,
        size / 2, size / 2, size / 2
      );
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(cv);
      tex.needsUpdate = true;
      return tex;
    };
    const glowTex = makeGlowTexture();

    // ---- Build the network of peer nodes -----------------------------------
    const NODE_COUNT = reduceMotion ? 70 : 150;
    const SPREAD_XY = 62;
    const SPREAD_Z = 34;
    const nodes = []; // { pos: Vector3 }
    const positions = new Float32Array(NODE_COUNT * 3);
    const colors = new Float32Array(NODE_COUNT * 3);
    const tint = new THREE.Color();

    const nodeRoles = []; // per node: { kind: 0 green | 1 cyan | 2 violet→cyan, mix }

    const writeNodeColor = (i) => {
      const role = nodeRoles[i];
      if (role.kind === 0) tint.copy(GREEN);
      else if (role.kind === 1) tint.copy(CYAN);
      else tint.copy(VIOLET).lerp(CYAN, role.mix);
      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;
    };

    for (let i = 0; i < NODE_COUNT; i++) {
      const pos = new THREE.Vector3(
        (Math.random() - 0.5) * SPREAD_XY,
        (Math.random() - 0.5) * SPREAD_XY,
        (Math.random() - 0.5) * SPREAD_Z - 4
      );
      nodes.push({ pos });
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y;
      positions[i * 3 + 2] = pos.z;

      // Mostly violet with green / cyan accents for a few "active" peers.
      const r = Math.random();
      const kind = r > 0.86 ? 0 : r > 0.72 ? 1 : 2;
      nodeRoles.push({ kind, mix: Math.random() * 0.25 });
      writeNodeColor(i);
    }

    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    nodeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const nodeMat = new THREE.PointsMaterial({
      size: 1.9,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: pal.nodeOpacity,
      depthWrite: false,
      blending: pal.blending,
      sizeAttenuation: true,
    });
    const nodePoints = new THREE.Points(nodeGeo, nodeMat);

    const group = new THREE.Group();
    group.add(nodePoints);
    scene.add(group);

    // ---- Encrypted links: connect nearby peers -----------------------------
    const LINK_DIST = 15;
    const MAX_LINKS_PER_NODE = 3;
    const edges = []; // { a: Vector3, b: Vector3 }
    const linkVerts = [];
    const linkCols = [];
    const linkColor = new THREE.Color();

    // Fills 6 floats (both line endpoints) from a stored edge tint + fade so
    // links can be recolored in place when the theme flips.
    const writeLinkColorInto = (arr, offset, mix, fade) => {
      linkColor.copy(VIOLET).lerp(CYAN, mix);
      const c = 0.22 + fade * 0.4; // closer = brighter/darker
      arr[offset] = linkColor.r * c;
      arr[offset + 1] = linkColor.g * c;
      arr[offset + 2] = linkColor.b * c;
      arr[offset + 3] = linkColor.r * c;
      arr[offset + 4] = linkColor.g * c;
      arr[offset + 5] = linkColor.b * c;
    };

    for (let i = 0; i < NODE_COUNT; i++) {
      let made = 0;
      for (let j = i + 1; j < NODE_COUNT && made < MAX_LINKS_PER_NODE; j++) {
        const d = nodes[i].pos.distanceTo(nodes[j].pos);
        if (d < LINK_DIST) {
          made++;
          const fade = 1 - d / LINK_DIST; // closer = brighter
          const mix = Math.random() * 0.5;
          edges.push({ a: nodes[i].pos, b: nodes[j].pos, fade, mix });
          const a = nodes[i].pos;
          const b = nodes[j].pos;
          linkVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
          const base = linkCols.length;
          linkCols.push(0, 0, 0, 0, 0, 0);
          writeLinkColorInto(linkCols, base, mix, fade);
        }
      }
    }

    const linkGeo = new THREE.BufferGeometry();
    linkGeo.setAttribute('position', new THREE.Float32BufferAttribute(linkVerts, 3));
    linkGeo.setAttribute('color', new THREE.Float32BufferAttribute(linkCols, 3));
    const linkMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: pal.linkOpacity,
      depthWrite: false,
      blending: pal.blending,
    });
    const links = new THREE.LineSegments(linkGeo, linkMat);
    group.add(links);

    // ---- Data pulses travelling along the links ----------------------------
    const PULSE_COUNT = reduceMotion ? 0 : Math.min(28, edges.length);
    const pulsePos = new Float32Array(Math.max(PULSE_COUNT, 1) * 3);
    const pulses = [];
    for (let i = 0; i < PULSE_COUNT; i++) {
      pulses.push({
        edge: (Math.random() * edges.length) | 0,
        t: Math.random(),
        speed: 0.004 + Math.random() * 0.01,
      });
    }
    const pulseGeo = new THREE.BufferGeometry();
    pulseGeo.setAttribute('position', new THREE.BufferAttribute(pulsePos, 3));
    const pulseMat = new THREE.PointsMaterial({
      size: 1.5,
      map: glowTex,
      color: GREEN,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: pal.blending,
      sizeAttenuation: true,
    });
    const pulsePoints = new THREE.Points(pulseGeo, pulseMat);
    if (PULSE_COUNT > 0) group.add(pulsePoints);

    // ---- Theme flips: recolor + reblend in place ---------------------------
    const recolorNodes = () => {
      for (let i = 0; i < NODE_COUNT; i++) writeNodeColor(i);
      nodeGeo.attributes.color.needsUpdate = true;
    };
    const linkColorArr = linkGeo.attributes.color.array;
    const recolorLinks = () => {
      for (let k = 0; k < edges.length; k++) {
        writeLinkColorInto(linkColorArr, k * 6, edges[k].mix, edges[k].fade);
      }
      linkGeo.attributes.color.needsUpdate = true;
    };

    const applyTheme = (next) => {
      theme = next;
      pal = PALETTES[theme];
      VIOLET.set(pal.violet);
      GREEN.set(pal.green);
      CYAN.set(pal.cyan);
      renderer.setClearColor(pal.bg, pal.clearAlpha);
      scene.fog.color.set(pal.bg);
      nodeMat.blending = pal.blending;
      nodeMat.needsUpdate = true;
      linkMat.blending = pal.blending;
      linkMat.needsUpdate = true;
      pulseMat.color.copy(GREEN);
      pulseMat.blending = pal.blending;
      pulseMat.needsUpdate = true;
      recolorNodes();
      recolorLinks();
      if (reduceMotion) render(0); // no anim loop → repaint the static frame
    };

    const themeObserver = new MutationObserver(() => {
      const next = readTheme();
      if (next !== theme) applyTheme(next);
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    // ---- Interaction: scroll parallax + subtle mouse influence -------------
    let scrollY = 0;
    let targetScroll = 0;
    const scrollEl = document.querySelector('.app-container');
    const onScroll = () => {
      targetScroll = scrollEl ? scrollEl.scrollTop : window.scrollY;
    };
    (scrollEl || window).addEventListener('scroll', onScroll, { passive: true });

    let mouseX = 0;
    let mouseY = 0;
    let targetMouseX = 0;
    let targetMouseY = 0;
    const onMouseMove = (e) => {
      targetMouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetMouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    if (!reduceMotion) {
      window.addEventListener('mousemove', onMouseMove, { passive: true });
    }

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    // ---- Render loop -------------------------------------------------------
    let animationId;
    let running = true;
    const clock = new THREE.Clock();
    const tmp = new THREE.Vector3();

    const onVisibility = () => {
      running = !document.hidden;
      if (running) {
        clock.getDelta(); // discard the gap so motion doesn't jump
        animate();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const render = (elapsed) => {
      // Smoothed scroll → parallax depth + gentle group tilt
      scrollY += (targetScroll - scrollY) * 0.06;
      const sh = scrollEl ? scrollEl.scrollHeight : document.body.clientHeight;
      const ch = scrollEl ? scrollEl.clientHeight : window.innerHeight;
      const progress = Math.max(0, Math.min(1, scrollY / (sh - ch || 1)));

      mouseX += (targetMouseX - mouseX) * 0.04;
      mouseY += (targetMouseY - mouseY) * 0.04;

      // Calm, continuous rotation of the whole constellation
      group.rotation.y = elapsed * 0.02 + mouseX * 0.25 + progress * 0.6;
      group.rotation.x = Math.sin(elapsed * 0.05) * 0.06 - mouseY * 0.18;

      // Parallax: dolly + drift with scroll
      camera.position.y = THREE.MathUtils.lerp(0, -14, progress);
      camera.position.z = THREE.MathUtils.lerp(42, 30, progress);
      camera.lookAt(0, group.position.y, 0);

      // Nodes gently breathe (base tracks the active theme's opacity)
      nodeMat.opacity = pal.nodeOpacity - 0.15 + Math.sin(elapsed * 1.1) * 0.12;
      linkMat.opacity = pal.linkOpacity - 0.1 + Math.sin(elapsed * 0.7) * 0.12;

      // Advance data pulses along their links
      for (let i = 0; i < PULSE_COUNT; i++) {
        const p = pulses[i];
        p.t += p.speed;
        if (p.t >= 1) {
          p.t = 0;
          p.edge = (Math.random() * edges.length) | 0;
        }
        const e = edges[p.edge];
        tmp.copy(e.a).lerp(e.b, p.t);
        pulsePos[i * 3] = tmp.x;
        pulsePos[i * 3 + 1] = tmp.y;
        pulsePos[i * 3 + 2] = tmp.z;
      }
      if (PULSE_COUNT > 0) pulseGeo.attributes.position.needsUpdate = true;

      renderer.render(scene, camera);
    };

    let elapsed = 0;
    const animate = () => {
      if (!running) return;
      animationId = requestAnimationFrame(animate);
      elapsed += clock.getDelta();
      render(elapsed);
    };

    if (reduceMotion) {
      // Draw a single calm frame, no continuous animation.
      render(0);
    } else {
      animate();
    }

    // ---- Cleanup -----------------------------------------------------------
    return () => {
      running = false;
      cancelAnimationFrame(animationId);
      themeObserver.disconnect();
      (scrollEl || window).removeEventListener('scroll', onScroll);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      if (mount && renderer.domElement && mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
      nodeGeo.dispose();
      nodeMat.dispose();
      linkGeo.dispose();
      linkMat.dispose();
      pulseGeo.dispose();
      pulseMat.dispose();
      glowTex.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 0,
        pointerEvents: 'none',
      }}
    />
  );
}
