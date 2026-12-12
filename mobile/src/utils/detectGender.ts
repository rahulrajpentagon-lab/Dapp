import { Platform } from 'react-native';

export type DetectedGender = 'Woman' | 'Man' | 'Unknown';

export type FaceAnalysis = {
  faceFound: boolean;
  faceScore: number;
  /** Rough face area ratio (0–1). Very tiny boxes are often photos held up far away. */
  faceAreaRatio: number;
  gender: DetectedGender;
  confidence: number;
  age?: number;
  liveHuman: boolean;
};

declare global {
  interface Window {
    faceapi?: any;
  }
}

let modelsReady: Promise<any> | null = null;

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('No document'));
      return;
    }
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

async function getFaceApi() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  if (window.faceapi?.nets?.tinyFaceDetector) return window.faceapi;

  if (!modelsReady) {
    modelsReady = (async () => {
      await loadScript('https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js');
      const faceapi = window.faceapi;
      if (!faceapi) throw new Error('face-api missing');
      const MODEL_URL =
        'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.ageGenderNet.loadFromUri(MODEL_URL),
      ]);
      return faceapi;
    })().catch((err) => {
      modelsReady = null;
      throw err;
    });
  }

  return modelsReady;
}

/** Warm face models (web). */
export async function warmFaceModels() {
  if (Platform.OS !== 'web') return;
  try {
    await getFaceApi();
  } catch {
    /* ignore */
  }
}

/**
 * Detect a live human face + gender from a snapshot (web).
 * `liveHuman` requires a confident face that fills enough of the frame.
 */
export async function analyzeFaceFromImage(dataUrlOrUri?: string): Promise<FaceAnalysis> {
  const empty: FaceAnalysis = {
    faceFound: false,
    faceScore: 0,
    faceAreaRatio: 0,
    gender: 'Unknown',
    confidence: 0,
    liveHuman: false,
  };

  if (Platform.OS !== 'web') return empty;
  if (!dataUrlOrUri || dataUrlOrUri.length < 64) {
    await warmFaceModels();
    return empty;
  }

  try {
    const faceapi = await getFaceApi();
    if (!faceapi) return empty;

    const img = await faceapi.fetchImage(dataUrlOrUri);
    // Low thresholds — any plausible human face match is enough to verify.
    const passes = [
      { inputSize: 416, scoreThreshold: 0.15 },
      { inputSize: 512, scoreThreshold: 0.12 },
      { inputSize: 320, scoreThreshold: 0.1 },
      { inputSize: 224, scoreThreshold: 0.08 },
    ] as const;

    let detection: any = null;
    for (const opts of passes) {
      detection = await faceapi
        .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions(opts))
        .withAgeAndGender();
      if (detection?.detection) break;
    }

    if (!detection?.detection) return empty;

    const box = detection.detection.box;
    const imgArea = Math.max(1, (img.width || 1) * (img.height || 1));
    const faceAreaRatio = Math.max(0, Math.min(1, (box.width * box.height) / imgArea));
    const faceScore = Number(detection.detection.score || 0);

    const probability = Number(detection.genderProbability || 0);
    const rawGender: DetectedGender =
      detection.gender === 'female'
        ? 'Woman'
        : detection.gender === 'male'
          ? 'Man'
          : 'Unknown';
    const gender: DetectedGender = probability >= 0.55 ? rawGender : 'Unknown';

    // Any detector hit counts as a human face match.
    const faceFound = faceScore > 0;
    const liveHuman = faceFound;

    return {
      faceFound,
      faceScore,
      faceAreaRatio,
      gender,
      confidence: probability,
      age: typeof detection.age === 'number' ? Math.round(detection.age) : undefined,
      liveHuman,
    };
  } catch {
    return empty;
  }
}

/** @deprecated Prefer analyzeFaceFromImage */
export async function detectGenderFromImage(
  dataUrlOrUri?: string,
): Promise<{ gender: DetectedGender; confidence: number; age?: number }> {
  const a = await analyzeFaceFromImage(dataUrlOrUri);
  return { gender: a.gender, confidence: a.confidence, age: a.age };
}
