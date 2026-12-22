import { sceneColors } from './scene.js'
import { FaceLandmarker, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'

// 三個模型留在同一個 Worker，鏡頭原始影像不離開瀏覽器。
let face, pose, hands
async function load(base) {
  // 每個模型都需要初始化 loader，分開 URL 避免模組快取略過初始化。
  const wasm = name => ({ wasmLoaderPath: wasmLoaderPath + '?model=' + name, wasmBinaryPath })
  const options = file => ({
    baseOptions: { modelAssetPath: base + file + '.task' },
    runningMode: 'VIDEO',
  })
  face = await FaceLandmarker.createFromOptions(wasm('face'), {
    ...options('face_landmarker'), numFaces: 1, outputFaceBlendshapes: true,
  })
  pose = await PoseLandmarker.createFromOptions(wasm('pose'), options('pose_landmarker_lite'))
  hands = await HandLandmarker.createFromOptions(wasm('hands'), {
    ...options('hand_landmarker'), numHands: 2,
  })
}

// 臉部每幀處理。姿勢與手部分幀辨識，避免短暫眨眼被慢速推論漏掉。
let bodyFrame = true
let scene, lastColor = -Infinity
const small = new OffscreenCanvas(96, 54).getContext('2d', { willReadFrequently: true })
function detect(frame, time) {
  const { faceLandmarks, faceBlendshapes } = face.detectForVideo(frame, time)
  const scores = faceBlendshapes[0]?.categories
  const eye = side => scores?.find(c => c.categoryName === 'eyeBlink' + side)?.score
  const data = { time, aspect: frame.width / frame.height, face: null }
  if (faceLandmarks.length) {
    const points = faceLandmarks[0]
    data.face = { cheeks: [points[234], points[454]], left: eye('Left'), right: eye('Right') }
  }
  if (bodyFrame) {
    data.pose = pose.detectForVideo(frame, time).landmarks[0] ?? []
    if (time - lastColor > 175) {
      small.drawImage(frame, 0, 0, 96, 54)
      scene = sceneColors(small.getImageData(0, 0, 96, 54).data, 96, 54, data.pose, scene)
      data.scene = scene
      lastColor = time
    }
  } else {
    data.hands = hands.detectForVideo(frame, time).landmarks.map(points => points[0])
  }
  bodyFrame = !bodyFrame
  return data
}

self.onmessage = async ({ data }) => {
  try {
    if (data.base) {
      await load(data.base)
      self.postMessage({ ready: true })
    } else {
      self.postMessage(detect(data.frame, data.time))
    }
  } catch (error) {
    self.postMessage({ error: error.message || String(error) })
  } finally {
    data.frame?.close()
  }
}
