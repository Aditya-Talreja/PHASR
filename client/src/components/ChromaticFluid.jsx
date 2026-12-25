import { useEffect, useRef } from 'react';
import { vertexShader, fragmentShader } from '../assets/shaders/heatwave.js';

const PALETTE = ['#4a3a9c', '#8eb2ea', '#6e8c3c', '#d6f2ef', '#f2d48c'];
const FRAME_MS = 50;
const MAX_PIXELS = 320000;

export function ChromaticFluid({ paused = false }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || paused) return;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let program = null, vao = null, shaders = [], uniforms = {}, frame = 0;
    let last = 0, time = 0, lost = false, ready = false, width = 1, height = 1;
    const cursor = { x: .5, y: .5, glow: 0, inside: false };
    const waves = [];
    const waveData = new Float32Array(6);
    const colors = new Float32Array(24);
    PALETTE.forEach((hex, i) => {
      const n = parseInt(hex.slice(1), 16);
      colors.set([((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255], i * 3);
    });
    function release() {
      if (vao) gl.deleteVertexArray(vao);
      if (program) gl.deleteProgram(program);
      shaders.forEach(s => gl.deleteShader(s));
      vao = null; program = null; shaders = []; ready = false;
    }
    function initialize() {
      try {
        function compile(type, source) {
          const s = gl.createShader(type);
          if (!s) throw Error('Shader unavailable');
          shaders.push(s);
          gl.shaderSource(s, source);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error('Shader compilation failed');
          return s;
        }
        program = gl.createProgram();
        if (!program) throw Error('Program unavailable');
        gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexShader));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentShader));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Shader linking failed');
        vao = gl.createVertexArray();
        const names = ['uRes','uTime','uColors[0]','uColorCount','uBackground','uOrigin','uScale','uAngle','uSpacing','uSpread','uStretch','uSharpness','uHeat','uFill','uHaze','uGrain','uSeed','uShimmer','uFlow','uCursor','uDrag','uWaves[0]','uIntro','uFade','uOpacity'];
        uniforms = Object.fromEntries(names.map(n => [n, gl.getUniformLocation(program, n)]));
        ready = true;
        canvas.style.visibility = 'visible';
        resize();
      } catch {
        release();
        canvas.style.visibility = 'hidden';
      }
    }
    function resize() {
      if (!ready || lost) return;
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      const scale = Math.min(.75, Math.sqrt(MAX_PIXELS / (width * height)));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      last = 0;
    }
    function render() {
      const u = uniforms;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform1f(u.uTime, time * .5);
      gl.uniform3fv(u['uColors[0]'], colors);
      gl.uniform1f(u.uColorCount, PALETTE.length);
      gl.uniform4f(u.uBackground, 16 / 255, 16 / 255, 20 / 255, 1);
      gl.uniform2f(u.uOrigin, .5, .08);
      gl.uniform1f(u.uScale, 1);
      gl.uniform1f(u.uAngle, 0);
      gl.uniform1f(u.uSpacing, 1);
      gl.uniform1f(u.uSpread, 1.2);
      gl.uniform1f(u.uStretch, .68);
      gl.uniform1f(u.uSharpness, 1);
      gl.uniform1f(u.uHeat, 1);
      gl.uniform1f(u.uFill, .3);
      gl.uniform1f(u.uHaze, .025);
      gl.uniform1f(u.uGrain, 0);
      gl.uniform1f(u.uSeed, 1);
      gl.uniform1f(u.uShimmer, 0);
      gl.uniform1f(u.uFlow, time);
      gl.uniform4f(u.uCursor, (cursor.x - .5) * width / height, cursor.y - .08, 0, 0);
      gl.uniform2f(u.uDrag, 0, 0);
      waveData.fill(0);
      waves.forEach((wave, i) => {
        const age = time - wave.start;
        waveData[i * 2] = -.4 + age * 3.8;
        waveData[i * 2 + 1] = .7 * Math.pow(Math.max(0, 1 - age / 2.8), 1.6);
      });
      gl.uniform2fv(u['uWaves[0]'], waveData);
      gl.uniform2f(u.uIntro, 1000, 0);
      gl.uniform1f(u.uFade, 0);
      gl.uniform1f(u.uOpacity, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    }
    let lastDraw = 0;
    function draw(now) {
      frame = 0;
      if (!ready || lost || document.hidden) return;
      if (!lastDraw || now - lastDraw >= FRAME_MS) {
        const dt = last ? Math.min(.1, (now - last) / 1000) : 0;
        last = now; lastDraw = now;
        if (!motion.matches) {
          time += dt;
          cursor.glow += ((cursor.inside ? 1 : 0) - cursor.glow) * (1 - Math.exp(-dt / .4));
          while (waves.length && time - waves[0].start > 2.8) waves.shift();
        }
        render();
      }
      if (!motion.matches) frame = requestAnimationFrame(draw);
    }
    function wake() {
      cancelAnimationFrame(frame);
      last = 0; lastDraw = 0;
      if (ready && !lost && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function onResize() { resize(); wake(); }
    function onLost(e) {
      e.preventDefault(); lost = true; ready = false;
      cancelAnimationFrame(frame); canvas.style.visibility = 'hidden';
      program = null; vao = null; shaders = [];
    }
    function onRestored() { lost = false; initialize(); wake(); }
    canvas.style.visibility = 'hidden';
    initialize(); wake();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', wake);
    motion.addEventListener('change', wake);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', wake);
      motion.removeEventListener('change', wake);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      release(); canvas.style.visibility = 'hidden';
    };
  }, [paused]);
  return <div className="app-fluid" aria-hidden="true"><canvas ref={canvasRef} /></div>;
}
