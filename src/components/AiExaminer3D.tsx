import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { subscribeLipSync, type LipSyncFrameState } from '../services/lipSyncEngine';

interface AiExaminer3DProps {
  isSpeaking: boolean;
  isListening: boolean;
  isEvaluating: boolean;
  framing?: 'portrait' | 'videocall';
  onReady?: () => void;
  onError?: () => void;
}

const OCULUS_VISEMES = [
  'viseme_sil',
  'viseme_PP',
  'viseme_FF',
  'viseme_TH',
  'viseme_DD',
  'viseme_kk',
  'viseme_CH',
  'viseme_SS',
  'viseme_nn',
  'viseme_RR',
  'viseme_aa',
  'viseme_E',
  'viseme_I',
  'viseme_O',
  'viseme_U',
] as const;

export function AiExaminer3D({
  isSpeaking,
  isListening,
  isEvaluating,
  framing = 'videocall',
  onReady,
  onError,
}: AiExaminer3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({ isSpeaking, isListening, isEvaluating });
  const lipRef = useRef<LipSyncFrameState>({
    speaking: false,
    viseme: 'viseme_sil',
    group: 'sil',
    volume: 0,
    bands: [0, 0, 0, 0, 0, 0, 0],
    mode: 'idle',
  });

  useEffect(() => {
    propsRef.current = { isSpeaking, isListening, isEvaluating };
  }, [isSpeaking, isListening, isEvaluating]);

  useEffect(() => {
    return subscribeLipSync((next) => {
      lipRef.current = next;
    });
  }, []);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let resizeObserver: ResizeObserver | null = null;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onError?.();
      return;
    }

    const width = Math.max(120, container.clientWidth || 160);
    const height = Math.max(120, container.clientHeight || 160);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) onError?.();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 20);
    camera.position.set(0, 1.56, 0.72);
    camera.lookAt(0, 1.54, 0);

    // Studio 3-Point Jewel-Tone Lighting
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x312e81, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.65);
    keyLight.position.set(1.2, 2.2, 1.8);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc7d2fe, 0.75);
    fillLight.position.set(-1.5, 1.6, 1.2);
    scene.add(fillLight);

    // Subtle cool cyan/violet rim light so she pops like a studio broadcast!
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-0.9, 2.0, -1.4);
    scene.add(rimLight);

    const morphMeshes: THREE.Mesh[] = [];
    const bones: Record<string, THREE.Object3D> = {};
    let savedHeadPos: THREE.Vector3 | null = null;

    const applyCameraFraming = (aspect: number) => {
      if (!savedHeadPos) return;
      if (framing === 'videocall') {
        const isPortrait = aspect < 0.78;
        camera.fov = isPortrait ? 32 : 30;
        camera.updateProjectionMatrix();
        // Pull back slightly so full hair crown has generous headroom below top bar
        const zOffset = isPortrait ? 1.18 : 0.96;
        const yCam = isPortrait ? savedHeadPos.y - 0.02 : savedHeadPos.y + 0.01;
        const yLook = isPortrait ? savedHeadPos.y - 0.06 : savedHeadPos.y - 0.03;
        camera.position.set(savedHeadPos.x, yCam, savedHeadPos.z + zOffset);
        camera.lookAt(savedHeadPos.x, yLook, savedHeadPos.z);
      } else {
        camera.position.set(savedHeadPos.x, savedHeadPos.y + 0.03, savedHeadPos.z + 0.64);
        camera.lookAt(savedHeadPos.x, savedHeadPos.y + 0.02, savedHeadPos.z);
      }
    };

    const loader = new GLTFLoader();
    loader.load(
      './avatars/brunette.glb',
      (gltf) => {
        if (disposed) return;
        const avatar = gltf.scene;
        scene.add(avatar);

        avatar.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
            morphMeshes.push(obj);
          }
          if (obj.name) {
            bones[obj.name] = obj;
          }
        });

        // Relax arms down from T-pose into natural presenter posture
        // Relax arms down naturally by the sides (ReadyPlayerMe rig uses local X to lower arms from T-pose)
        if (bones.LeftArm) {
          bones.LeftArm.rotation.x = 1.25;
          bones.LeftArm.rotation.z = 0.08;
        }
        if (bones.RightArm) {
          bones.RightArm.rotation.x = 1.25;
          bones.RightArm.rotation.z = -0.08;
        }
        if (bones.LeftForeArm) {
          bones.LeftForeArm.rotation.x = 0.15;
          bones.LeftForeArm.rotation.z = 0.06;
        }
        if (bones.RightForeArm) {
          bones.RightForeArm.rotation.x = 0.15;
          bones.RightForeArm.rotation.z = -0.06;
        }

        // Auto-frame camera directly on Head bone world position with generous headroom
        avatar.updateMatrixWorld(true);
        const headBone = bones.Head;
        if (headBone) {
          const headPos = new THREE.Vector3();
          headBone.getWorldPosition(headPos);
          savedHeadPos = headPos;
          applyCameraFraming(camera.aspect);
        }

        onReady?.();
      },
      undefined,
      () => {
        if (!disposed) onError?.();
      }
    );

    const setMorph = (name: string, target: number, speed: number) => {
      for (const mesh of morphMeshes) {
        const idx = mesh.morphTargetDictionary?.[name];
        if (idx !== undefined && mesh.morphTargetInfluences) {
          const cur = mesh.morphTargetInfluences[idx] ?? 0;
          mesh.morphTargetInfluences[idx] = THREE.MathUtils.lerp(cur, target, speed);
        }
      }
    };

    // Natural human blink state
    let nextBlinkAt = performance.now() + 2600;
    let blinkEndAt = 0;

    // Subtle eye glance state
    let nextLookAt = performance.now() + 3200;
    let gazeX = 0;
    let gazeY = 0;

    const clock = new THREE.Clock();

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);

      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      const now = performance.now();
      const lip = lipRef.current;
      const { isSpeaking: propSpeaking, isListening: propListening, isEvaluating: propEval } = propsRef.current;
      // CRITICAL: Drive mouth visemes STRICTLY from live audio/phonetic lip-sync state,
      // NEVER from `propSpeaking` (which is true during network TTS fetch before sound plays!).
      const mouthActive = lip.speaking && lip.volume > 0.02;
      const activelySpeaking = lip.speaking;

      // Frame-rate independent exponential damping (silky-smooth on 60Hz, 120Hz, 144Hz alike!)
      const dampOpen = 1 - Math.exp(-17 * dt);
      const dampClose = 1 - Math.exp(-12 * dt);
      const lerpMed = 1 - Math.exp(-8 * dt);
      const lerpSlow = 1 - Math.exp(-4 * dt);

      // 1. REAL-TIME 15-VISEME OCULUS LIP-SYNC + NATURAL ARKIT CO-ARTICULATION
      const activeViseme = mouthActive ? lip.viseme : 'viseme_sil';
      const intensity = mouthActive ? Math.max(0.22, Math.min(0.92, 0.16 + lip.volume * 0.8)) : 0;

      for (const vName of OCULUS_VISEMES) {
        const target = vName === activeViseme && vName !== 'viseme_sil' ? intensity : 0;
        setMorph(vName, target, target > 0 ? dampOpen : dampClose);
      }

      // Natural jaw & lip co-articulation (funnel on O/U, gentle lip press on P/B/M)
      const isRound = activeViseme === 'viseme_O' || activeViseme === 'viseme_U' || activeViseme === 'viseme_RR';
      const isWide = activeViseme === 'viseme_aa' || activeViseme === 'viseme_DD';
      const isClosedLip = activeViseme === 'viseme_PP';

      const jawTarget =
        mouthActive && activeViseme !== 'viseme_sil' && !isClosedLip
          ? Math.min(0.42, (isWide ? 0.33 : isRound ? 0.25 : 0.16) * (0.4 + lip.volume * 0.68))
          : 0;
      setMorph('jawOpen', jawTarget, jawTarget > 0 ? dampOpen : dampClose);
      setMorph('mouthFunnel', mouthActive && isRound ? Math.min(0.35, lip.volume * 0.42) : 0, dampClose);
      setMorph('mouthClose', mouthActive && isClosedLip ? Math.min(0.45, lip.volume * 0.55) : 0, dampOpen);

      // Keep propSpeaking referenced for subtle rim light readiness
      const showSpeakingAura = activelySpeaking || propSpeaking;

      // 2. WARM EXAMINER SMILE & MICRO-EXPRESSIONS
      const smileTarget = activelySpeaking ? 0.24 : propListening ? 0.38 : 0.32;
      setMorph('mouthSmileLeft', smileTarget, lerpSlow);
      setMorph('mouthSmileRight', smileTarget, lerpSlow);
      setMorph('cheekSquintLeft', smileTarget * 0.45, lerpSlow);
      setMorph('cheekSquintRight', smileTarget * 0.45, lerpSlow);

      // Expressive eyebrows: lift slightly on stressed syllables or when listening attentively
      const browTarget = activelySpeaking
        ? Math.min(0.45, lip.volume * 0.5)
        : propListening
        ? 0.22
        : propEval
        ? 0.18
        : 0.06;
      setMorph('browInnerUp', browTarget, lerpMed);
      setMorph('browOuterUpLeft', browTarget * 0.4, lerpMed);
      setMorph('browOuterUpRight', browTarget * 0.4, lerpMed);

      // 3. NATURAL EYE BLINKING
      if (now >= nextBlinkAt && now > blinkEndAt) {
        blinkEndAt = now + 150;
        nextBlinkAt = now + 2600 + Math.random() * 2800;
      }
      const blinkTarget = now <= blinkEndAt ? 1 : 0;
      setMorph('eyeBlinkLeft', blinkTarget, Math.min(1, dt * 28));
      setMorph('eyeBlinkRight', blinkTarget, Math.min(1, dt * 28));

      // 4. NATURAL EYE SACCADES
      if (now >= nextLookAt) {
        gazeX = (Math.random() - 0.5) * 0.22;
        gazeY = (Math.random() - 0.5) * 0.14;
        nextLookAt = now + 2200 + Math.random() * 2600;
      }
      setMorph('eyeLookOutLeft', Math.max(0, gazeX), lerpSlow);
      setMorph('eyeLookInLeft', Math.max(0, -gazeX), lerpSlow);
      setMorph('eyeLookInRight', Math.max(0, gazeX), lerpSlow);
      setMorph('eyeLookOutRight', Math.max(0, -gazeX), lerpSlow);
      setMorph('eyeLookUpLeft', Math.max(0, gazeY), lerpSlow);
      setMorph('eyeLookUpRight', Math.max(0, gazeY), lerpSlow);
      setMorph('eyeLookDownLeft', Math.max(0, -gazeY), lerpSlow);
      setMorph('eyeLookDownRight', Math.max(0, -gazeY), lerpSlow);

      // 5. NATURAL BREATHING, HEAD SWAY & ATTENTIVE LISTENING NODS
      if (bones.Spine2) {
        bones.Spine2.rotation.x = Math.sin(t * 1.45) * 0.018;
      }
      if (bones.Head) {
        const targetHeadX = propListening
          ? Math.sin(t * 2.6) * 0.055 + 0.02
          : activelySpeaking
          ? Math.sin(t * 2.1) * 0.045 - lip.volume * 0.03
          : Math.sin(t * 0.9) * 0.022;
        const targetHeadY = propListening
          ? Math.sin(t * 1.1) * 0.06
          : activelySpeaking
          ? Math.sin(t * 1.35) * 0.08
          : Math.sin(t * 0.65) * 0.045;
        const targetHeadZ = propListening ? 0.04 : Math.sin(t * 0.85) * 0.028;

        bones.Head.rotation.x = THREE.MathUtils.lerp(bones.Head.rotation.x, targetHeadX, lerpMed);
        bones.Head.rotation.y = THREE.MathUtils.lerp(bones.Head.rotation.y, targetHeadY, lerpMed);
        bones.Head.rotation.z = THREE.MathUtils.lerp(bones.Head.rotation.z, targetHeadZ, lerpMed);
      }

      // Dynamic rim light tint matching status (Emerald speaking, Rose listening, Cyan idle)
      const targetColor = propListening
        ? 0xf43f5e
        : showSpeakingAura
        ? 0x34d399
        : propEval
        ? 0xfacc15
        : 0x38bdf8;
      rimLight.color.lerp(new THREE.Color(targetColor), lerpSlow);

      renderer!.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    resizeObserver = new ResizeObserver(() => {
      if (disposed || !renderer) return;
      const w = Math.max(120, container.clientWidth || 160);
      const h = Math.max(120, container.clientHeight || 160);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      applyCameraFraming(camera.aspect);
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
      }
      container.innerHTML = '';
    };
  }, [framing, onReady, onError]);

  return <div ref={hostRef} className="w-full h-full" />;
}
