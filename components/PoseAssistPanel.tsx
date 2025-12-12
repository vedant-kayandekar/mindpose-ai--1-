import React, { useEffect, useRef, useState } from 'react';
import { Camera, AlertCircle, ScanFace, Check, Eye } from 'lucide-react';
import { generatePoseCorrection } from '../services/geminiService';
import { PoseCorrectionResponse } from '../types';

// MediaPipe globals via CDN
declare global {
  interface Window {
    Pose: any;
    drawConnectors: any;
    drawLandmarks: any;
    POSE_CONNECTIONS: any;
    Camera: any;
  }
}

interface PoseAssistPanelProps {
  isActive: boolean; // True if in "Active" state (not intro/rest)
  timer: number;     // Current remaining time
  totalDuration: number;
  poseName: string;
  description: string;
  compactMode?: boolean; // New prop for mobile optimized view
}

export const PoseAssistPanel: React.FC<PoseAssistPanelProps> = ({ 
  isActive, 
  timer, 
  totalDuration,
  poseName, 
  description,
  compactMode = false
}) => {
  const [isEnabled, setIsEnabled] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [feedback, setFeedback] = useState<PoseCorrectionResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const poseRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestRef = useRef<number>(0);
  const latestLandmarksRef = useRef<any>(null);
  
  // Track analysis state per pose
  const hasAnalyzedRef = useRef(false);
  const lastPoseRef = useRef(poseName);

  // Reset analysis when pose changes
  useEffect(() => {
    if (poseName !== lastPoseRef.current) {
        setFeedback(null);
        setIsAnalyzing(false);
        hasAnalyzedRef.current = false;
        lastPoseRef.current = poseName;
    }
  }, [poseName]);

  // --- MediaPipe Setup ---
  useEffect(() => {
    if (!isEnabled) {
       stopCamera();
       return;
    }

    const initPose = async () => {
       if (!window.Pose) {
          console.error("MediaPipe Pose not loaded");
          return;
       }

       const pose = new window.Pose({locateFile: (file: string) => {
         return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
       }});

       pose.setOptions({
         modelComplexity: 1,
         smoothLandmarks: true,
         enableSegmentation: false,
         minDetectionConfidence: 0.5,
         minTrackingConfidence: 0.5
       });

       pose.onResults(onResults);
       poseRef.current = pose;

       startCamera();
    };

    initPose();

    return () => {
       stopCamera();
    };
  }, [isEnabled]);

  // --- Trigger Logic ---
  // If active, enabled, not yet analyzed, and we are at midpoint of duration
  useEffect(() => {
    const midPoint = Math.floor(totalDuration / 2);
    
    if (
        isActive && 
        isEnabled && 
        !hasAnalyzedRef.current && 
        !isAnalyzing && 
        timer === midPoint
    ) {
        captureAndAnalyze();
    }
  }, [isActive, isEnabled, timer, totalDuration, isAnalyzing]);


  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadeddata = () => {
           setHasPermission(true);
           predictWebcam();
        };
      }
      streamRef.current = stream;
    } catch (err) {
      console.error("Camera error", err);
      setHasPermission(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
       streamRef.current.getTracks().forEach(track => track.stop());
       streamRef.current = null;
    }
    if (requestRef.current) {
       cancelAnimationFrame(requestRef.current);
    }
  };

  const predictWebcam = async () => {
    if (isEnabled && videoRef.current && poseRef.current) {
       await poseRef.current.send({image: videoRef.current});
       requestRef.current = requestAnimationFrame(predictWebcam);
    }
  };

  const onResults = (results: any) => {
    if (!canvasRef.current || !videoRef.current) return;
    
    latestLandmarksRef.current = results.poseLandmarks;

    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const width = canvasRef.current.width;
    const height = canvasRef.current.height;

    ctx.save();
    ctx.clearRect(0, 0, width, height);
    
    // Draw Webcam feed
    ctx.drawImage(results.image, 0, 0, width, height);

    // Draw Skeleton
    if (results.poseLandmarks && window.drawConnectors && window.drawLandmarks) {
        window.drawConnectors(ctx, results.poseLandmarks, window.POSE_CONNECTIONS,
                     {color: '#2dd4bf', lineWidth: 2}); // Teal color
        window.drawLandmarks(ctx, results.poseLandmarks,
                     {color: '#ffffff', lineWidth: 1, radius: 3});
    }
    ctx.restore();
  };

  // --- Analysis Helpers ---

  const calculateAngle = (a: any, b: any, c: any) => {
      if (!a || !b || !c) return 0;
      const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
      let angle = Math.abs(radians * 180.0 / Math.PI);
      if (angle > 180.0) angle = 360 - angle;
      return Math.round(angle);
  }

  const getPoseSummary = (landmarks: any[]) => {
      // Landmarks: 11=L_Shoulder, 12=R_Shoulder, 13=L_Elbow, 14=R_Elbow, 15=L_Wrist, 16=R_Wrist
      // 23=L_Hip, 24=R_Hip, 25=L_Knee, 26=R_Knee, 27=L_Ankle, 28=R_Ankle
      
      const leftElbowAngle = calculateAngle(landmarks[11], landmarks[13], landmarks[15]);
      const rightElbowAngle = calculateAngle(landmarks[12], landmarks[14], landmarks[16]);
      const leftKneeAngle = calculateAngle(landmarks[23], landmarks[25], landmarks[27]);
      const rightKneeAngle = calculateAngle(landmarks[24], landmarks[26], landmarks[28]);
      const leftHipAngle = calculateAngle(landmarks[11], landmarks[23], landmarks[25]);
      const rightHipAngle = calculateAngle(landmarks[12], landmarks[24], landmarks[26]);

      return `
        Key Angles:
        Left Elbow: ${leftElbowAngle}°
        Right Elbow: ${rightElbowAngle}°
        Left Knee: ${leftKneeAngle}°
        Right Knee: ${rightKneeAngle}°
        Left Hip: ${leftHipAngle}°
        Right Hip: ${rightHipAngle}°
        
        Visibility:
        Left Foot Visible: ${landmarks[27].visibility > 0.5}
        Right Foot Visible: ${landmarks[28].visibility > 0.5}
      `;
  };

  const captureAndAnalyze = async () => {
     if (!canvasRef.current || !latestLandmarksRef.current) return;
     
     hasAnalyzedRef.current = true;
     setIsAnalyzing(true);
     
     try {
         // 1. Get Image
         const base64Image = canvasRef.current.toDataURL('image/jpeg').split(',')[1];
         
         // 2. Get Summary
         const summary = getPoseSummary(latestLandmarksRef.current);
         
         // 3. Call AI
         const result = await generatePoseCorrection(base64Image, poseName, description, summary);
         setFeedback(result);
     } catch (e) {
         console.error("Correction failed", e);
     } finally {
         setIsAnalyzing(false);
     }
  };

  // --- Compact Mode Render (Mobile) ---
  if (compactMode) {
      return (
          <div className="relative w-full h-full bg-slate-900 overflow-hidden">
               {/* Header / Title */}
               <div className="absolute top-0 left-0 right-0 p-3 bg-gradient-to-b from-black/80 to-transparent z-20 flex justify-between items-start pointer-events-none">
                    <div className="flex flex-col items-start">
                        <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center">
                            Pose Assist 
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300 text-[9px] border border-teal-500/30">BETA</span>
                        </span>
                        {!isEnabled && <p className="text-[10px] text-slate-400 mt-1 max-w-[150px]">Camera disabled</p>}
                    </div>
                    
                    <button 
                        onClick={() => setIsEnabled(!isEnabled)}
                        className="pointer-events-auto bg-black/40 backdrop-blur-md border border-white/20 text-white px-3 py-1.5 rounded-full text-xs font-medium active:bg-teal-600 transition-colors"
                    >
                        {isEnabled ? 'Stop' : 'Enable Camera'}
                    </button>
               </div>

               {/* Video Feed or Placeholder */}
               {!isEnabled ? (
                   <div className="absolute inset-0 flex flex-col items-center justify-center opacity-30">
                       <ScanFace className="w-16 h-16 text-slate-500" />
                   </div>
               ) : (
                   <>
                       <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" autoPlay muted playsInline />
                       <canvas ref={canvasRef} className="absolute inset-0 w-full h-full object-cover" width={640} height={480} />
                   </>
               )}

               {/* Feedback Overlay - Bottom of Video */}
               {isEnabled && (
                   <div className="absolute bottom-0 left-0 right-0 bg-slate-900/90 backdrop-blur-md border-t border-slate-700 p-4 animate-in slide-in-from-bottom-10 duration-300">
                       {isAnalyzing ? (
                           <div className="flex items-center justify-center space-x-3 py-2">
                               <div className="w-2 h-2 bg-teal-400 rounded-full animate-pulse"></div>
                               <span className="text-xs font-bold text-teal-100 uppercase tracking-wider">Analyzing Pose...</span>
                           </div>
                       ) : feedback ? (
                           <div>
                                <div className="flex justify-between items-center mb-2">
                                    <h4 className="text-xs font-bold text-slate-300 uppercase">AI Feedback</h4>
                                    <span className={`text-[10px] px-2 py-0.5 rounded border uppercase font-bold tracking-wider ${
                                        feedback.confidence === 'high' ? 'text-green-400 border-green-400/30 bg-green-400/10' :
                                        feedback.confidence === 'medium' ? 'text-yellow-400 border-yellow-400/30 bg-yellow-400/10' :
                                        'text-red-400 border-red-400/30 bg-red-400/10'
                                    }`}>
                                        {feedback.confidence} Confidence
                                    </span>
                                </div>
                                <ul className="space-y-1.5">
                                    {feedback.hints.map((hint, i) => (
                                        <li key={i} className="flex items-start text-sm text-white">
                                            <Check className="w-4 h-4 text-teal-500 mr-2 mt-0.5 flex-shrink-0" />
                                            {hint}
                                        </li>
                                    ))}
                                </ul>
                           </div>
                       ) : (
                           <p className="text-xs text-center text-slate-500 py-1">
                               {isActive ? "Hold steady. AI is watching..." : "Waiting for active pose..."}
                           </p>
                       )}
                   </div>
               )}
          </div>
      )
  }

  // --- Desktop/Standard Mode Render ---
  return (
    <div className="bg-slate-800 rounded-3xl p-4 shadow-xl border border-slate-700 h-full flex flex-col">
       <div className="flex items-center justify-between mb-4">
          <h3 className="text-white font-semibold flex items-center">
             <ScanFace className="w-5 h-5 mr-2 text-teal-400" />
             Pose Assist <span className="ml-2 text-[10px] bg-teal-900 text-teal-300 px-2 py-0.5 rounded-full uppercase font-bold tracking-wider">Beta</span>
          </h3>
          <button 
             onClick={() => setIsEnabled(!isEnabled)}
             className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${isEnabled ? 'bg-red-500/20 text-red-300 hover:bg-red-500/30' : 'bg-teal-500/20 text-teal-300 hover:bg-teal-500/30'}`}
          >
             {isEnabled ? 'Disable Camera' : 'Enable Camera'}
          </button>
       </div>

       {!isEnabled ? (
           <div className="flex-1 flex flex-col items-center justify-center bg-slate-900/50 rounded-xl border border-dashed border-slate-600 min-h-[300px] text-slate-500 p-6 text-center">
               <Camera className="w-12 h-12 mb-3 opacity-50" />
               <p className="text-sm">Enable camera to get real-time AI alignment suggestions for {poseName}.</p>
               <p className="text-xs mt-4 opacity-70">Privacy Note: Images are analyzed locally or sent ephemerally to AI. No video is stored.</p>
           </div>
       ) : (
           <div className="flex flex-col space-y-4 flex-1">
               {/* Video Area */}
               <div className="relative aspect-[4/3] w-full bg-black rounded-xl overflow-hidden shadow-inner border border-slate-600">
                   <video 
                      ref={videoRef} 
                      className="absolute inset-0 w-full h-full object-cover opacity-0" 
                      autoPlay 
                      muted 
                      playsInline 
                   />
                   <canvas 
                      ref={canvasRef} 
                      className="absolute inset-0 w-full h-full object-cover" 
                      width={640} 
                      height={480} 
                   />
                   
                   {!hasPermission && (
                       <div className="absolute inset-0 flex items-center justify-center text-white bg-black/80">
                           <p className="text-sm">Waiting for camera...</p>
                       </div>
                   )}
                   
                   {isAnalyzing && (
                       <div className="absolute top-4 right-4 bg-black/70 backdrop-blur-md px-3 py-1 rounded-full flex items-center space-x-2 border border-white/10">
                           <div className="w-2 h-2 bg-teal-400 rounded-full animate-pulse" />
                           <span className="text-[10px] text-teal-100 font-bold uppercase tracking-wider">Analyzing</span>
                       </div>
                   )}
               </div>

               {/* Feedback Area */}
               <div className="bg-slate-900/80 rounded-xl p-4 min-h-[120px] border border-slate-600/50 flex-1">
                  {feedback ? (
                      <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                          <div className="flex items-center justify-between mb-2">
                             <span className={`text-[10px] px-2 py-0.5 rounded border uppercase font-bold tracking-wider ${
                                 feedback.confidence === 'high' ? 'text-green-400 border-green-400/30 bg-green-400/10' :
                                 feedback.confidence === 'medium' ? 'text-yellow-400 border-yellow-400/30 bg-yellow-400/10' :
                                 'text-red-400 border-red-400/30 bg-red-400/10'
                             }`}>
                                 Confidence: {feedback.confidence}
                             </span>
                          </div>
                          <ul className="space-y-2 mb-3">
                              {feedback.hints.map((hint, i) => (
                                  <li key={i} className="flex items-start text-sm text-slate-200">
                                      <Check className="w-4 h-4 text-teal-500 mr-2 mt-0.5 flex-shrink-0" />
                                      {hint}
                                  </li>
                              ))}
                          </ul>
                          <p className="text-xs text-slate-500 border-t border-slate-700 pt-2 flex items-center">
                              <AlertCircle className="w-3 h-3 mr-1" />
                              {feedback.safety_note}
                          </p>
                      </div>
                  ) : hasAnalyzedRef.current && !isAnalyzing ? (
                      <div className="flex flex-col items-center justify-center h-full text-slate-500 text-xs">
                          <p>Analysis complete. No specific hints generated.</p>
                      </div>
                  ) : isActive ? (
                      <div className="flex flex-col items-center justify-center h-full text-slate-500 text-xs">
                          <Eye className="w-5 h-5 mb-2 opacity-50" />
                          <p>Hold pose steady. AI will analyze at 15s mark.</p>
                      </div>
                  ) : (
                      <div className="flex flex-col items-center justify-center h-full text-slate-500 text-xs">
                          <p>Waiting for active pose...</p>
                      </div>
                  )}
               </div>
           </div>
       )}
    </div>
  );
};