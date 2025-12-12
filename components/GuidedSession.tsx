import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, SkipForward, CheckCircle2, Image as ImageIcon, Volume2, RotateCcw, Maximize2, Minimize2, ChevronLeft, Sparkles, Laptop, Info, X } from 'lucide-react';
import { YogaPlan, YogaPose } from '../types';
import { generatePoseImage, generateGeminiTTS } from '../services/geminiService';
import { PoseAssistPanel } from './PoseAssistPanel';

interface GuidedSessionProps {
  plan: YogaPlan;
  onExit: () => void;
  useGeminiTTS: boolean; // Control Prop: true = Main Mode, false = Testing Mode
}

interface StepAssets {
  image: string | null;
  audio: ArrayBuffer | null;
  poseName: string; // To verify cache validity
  text: string;     // Store text for fallback TTS
}

const POSE_DURATION = 30;
const REST_DURATION = 15;

export const GuidedSession: React.FC<GuidedSessionProps> = ({ plan, onExit, useGeminiTTS }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [sessionState, setSessionState] = useState<'intro' | 'active' | 'rest' | 'finished'>('intro');
  const [timer, setTimer] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  
  // Display State
  const [poseImage, setPoseImage] = useState<string | null>(null);
  const [loadingAssets, setLoadingAssets] = useState(false);
  
  // Mobile Overlay State
  const [showPoseInfo, setShowPoseInfo] = useState(true);
  
  // Caching mechanism
  const assetCache = useRef<Map<number, StepAssets>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const introSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const mountedRef = useRef(true);
  
  const totalSteps = plan.routine.length;

  // Initialize Audio Context
  useEffect(() => {
    mountedRef.current = true;
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return () => {
      mountedRef.current = false;
      stopAllAudio();
      audioContextRef.current?.close();
    };
  }, []);

  // --- Auto-Hide Info Overlay (Mobile) ---
  useEffect(() => {
    setShowPoseInfo(true);
    const t = setTimeout(() => {
        if (mountedRef.current) setShowPoseInfo(false);
    }, 5000); // Hide after 5 seconds
    return () => clearTimeout(t);
  }, [currentStep]);

  // --- Helper: Decode Raw PCM ---
  const decodePCMData = (buffer: ArrayBuffer, ctx: AudioContext) => {
    const pcm16 = new Int16Array(buffer);
    const sampleRate = 24000;
    const audioBuffer = ctx.createBuffer(1, pcm16.length, sampleRate);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < pcm16.length; i++) {
      channelData[i] = pcm16[i] / 32768.0;
    }
    return audioBuffer;
  };

  // --- Helper: Stop Audio ---
  const stopAllAudio = () => {
    if (introSourceRef.current) {
        try { introSourceRef.current.stop(); } catch(e) {}
        introSourceRef.current = null;
    }
    window.speechSynthesis.cancel();
  }

  // --- Asset Loading Logic ---

  const loadStepAssets = async (stepIndex: number): Promise<StepAssets> => {
    // Check Cache
    if (assetCache.current.has(stepIndex)) {
      const cached = assetCache.current.get(stepIndex)!;
      if (cached.poseName === plan.routine[stepIndex].pose_name) {
        return cached;
      }
    }

    const pose = plan.routine[stepIndex];
    console.log(`Generating assets for step ${stepIndex}: ${pose.pose_name}`);

    // Parallel requests
    // LOGIC: Always attempt to generate image, regardless of mode
    let imagePromise = generatePoseImage(pose.pose_name).catch(e => {
        console.warn(`Failed to gen image for ${pose.pose_name}`, e);
        return null;
    });

    const text = `Next up is ${pose.pose_name}. ${pose.description}. Get into position.`;
    
    // Logic for TTS: Use Gemini only if in Main Mode (Audio quota is separate consideration)
    let audioPromise = Promise.resolve(null);
    if (useGeminiTTS) {
        // @ts-ignore - TS might infer null return type incorrectly
        audioPromise = generateGeminiTTS(text).catch(e => {
            console.warn(`Failed to gen TTS for ${pose.pose_name}`, e);
            return null;
        });
    }

    const [img, aud] = await Promise.all([imagePromise, audioPromise]);

    const data: StepAssets = {
      image: img,
      audio: aud,
      poseName: pose.pose_name,
      text: text
    };

    assetCache.current.set(stepIndex, data);
    return data;
  };

  // --- Main Sequence Logic ---

  useEffect(() => {
    if (sessionState === 'finished') return;

    // Reset loop
    stopAllAudio();
    setIsPaused(false);

    const setupStep = async () => {
      if (sessionState === 'intro') {
        setLoadingAssets(true);
        const assets = await loadStepAssets(currentStep);
        
        if (!mountedRef.current) return;
        
        setPoseImage(assets.image);
        setLoadingAssets(false);

        // Play Intro Audio
        if (assets.audio) {
          playAudioBuffer(assets.audio);
        } else {
          // Fallback if TTS failed (Quota Exceeded) OR disabled -> Use Browser TTS
          console.log(`Using browser fallback TTS for intro (Gemini Mode: ${useGeminiTTS})`);
          const u = new SpeechSynthesisUtterance(assets.text);
          const female = getFemaleVoice();
          if (female) u.voice = female;
          u.rate = 1.0;
          u.onend = () => {
             if (mountedRef.current) startActiveTimer();
          };
          window.speechSynthesis.speak(u);
        }

        // Prefetch NEXT step assets
        if (currentStep + 1 < totalSteps) {
            loadStepAssets(currentStep + 1);
        }
      }
    };

    setupStep();
  }, [currentStep, sessionState, useGeminiTTS]);

  const playAudioBuffer = async (buffer: ArrayBuffer) => {
    if (!audioContextRef.current) return;
    try {
      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
      }

      // Decode
      const audioBuffer = decodePCMData(buffer, audioContextRef.current);
      
      const source = audioContextRef.current.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContextRef.current.destination);
      
      source.onended = () => {
        // Only start timer if we are still in intro state
        if (mountedRef.current) {
            startActiveTimer();
        }
      };
      
      introSourceRef.current = source;
      source.start(0);
    } catch (e) {
      console.error("Audio play error", e);
      startActiveTimer();
    }
  };

  const getFemaleVoice = () => {
     const voices = window.speechSynthesis.getVoices();
     let v = voices.find(v => v.name.toLowerCase().includes('female'));
     if (!v) v = voices.find(v => v.name.includes('Samantha'));
     if (!v) v = voices.find(v => v.name.includes('Google US English'));
     return v;
  };

  const startActiveTimer = () => {
    setSessionState(prev => {
        if (prev !== 'intro') return prev;
        
        // Play small beep or prompt
        const u = new SpeechSynthesisUtterance("Begin.");
        const female = getFemaleVoice();
        if (female) u.voice = female;
        u.rate = 1.0;
        window.speechSynthesis.speak(u);
        
        setTimer(POSE_DURATION);
        return 'active';
    });
  };

  const startRest = () => {
    setSessionState('rest');
    setTimer(REST_DURATION);
    
    const u = new SpeechSynthesisUtterance("Relax and rest for 15 seconds.");
    const female = getFemaleVoice();
    if (female) u.voice = female;
    u.rate = 1.0;
    window.speechSynthesis.speak(u);
  };

  // Timer Logic
  useEffect(() => {
    let interval: any;
    if (!isPaused && (sessionState === 'active' || sessionState === 'rest') && timer > 0) {
      interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    } else if (timer === 0) {
      if (sessionState === 'active') {
        startRest();
      } else if (sessionState === 'rest') {
        if (currentStep < totalSteps - 1) {
          setCurrentStep(c => c + 1);
          setSessionState('intro');
        } else {
          setSessionState('finished');
        }
      }
    }
    return () => clearInterval(interval);
  }, [timer, isPaused, sessionState, currentStep, totalSteps]);

  // --- Handlers ---

  const handleNext = () => {
    stopAllAudio();
    if (currentStep < totalSteps - 1) {
      setCurrentStep(c => c + 1);
      setSessionState('intro');
    } else {
      setSessionState('finished');
    }
  };

  const handleRestartTimer = () => {
      if (sessionState === 'active') {
          setTimer(POSE_DURATION);
      } else if (sessionState === 'rest') {
          setTimer(REST_DURATION);
      }
      setIsPaused(false);
  };

  if (sessionState === 'finished') {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-8 text-center text-white">
        <div className="w-20 h-20 bg-teal-500/20 rounded-full flex items-center justify-center mb-6">
          <CheckCircle2 className="w-10 h-10 text-teal-400" />
        </div>
        <h2 className="text-3xl font-bold">Namaste!</h2>
        <p className="text-slate-400 mt-2 mb-8">You have completed your session.</p>
        <button onClick={onExit} className="px-8 py-3 bg-teal-600 text-white rounded-full hover:bg-teal-700 font-medium">
          Back to Overview
        </button>
      </div>
    );
  }

  const currentPose = plan.routine[currentStep];

  return (
    <div className="h-[100dvh] bg-slate-900 text-white flex flex-col overflow-hidden">
      
      {/* 
        ========================================
        MOBILE LAYOUT (Single View / No Scroll) < 1024px
        ========================================
      */}
      <div className="lg:hidden flex flex-col h-full">
          
          {/* 1. Header & Steps (Fixed) */}
          <div className="h-14 flex items-center px-4 gap-4 bg-slate-900 z-20 flex-shrink-0">
             <button onClick={onExit} className="p-1 text-slate-400 hover:text-white"><ChevronLeft className="w-6 h-6"/></button>
             <div className="flex-1 flex gap-1.5 overflow-x-auto scrollbar-hide">
                {plan.routine.map((_, idx) => (
                    <div key={idx} className={`h-1.5 rounded-full flex-shrink-0 transition-all duration-300 ${idx === currentStep ? 'w-8 bg-teal-400' : 'w-4 bg-slate-700'}`} />
                ))}
             </div>
             <span className="text-xs font-mono text-slate-500">{currentStep + 1}/{totalSteps}</span>
          </div>

          {/* 2. Main Pose Image (Flex 1 - Takes available top space) */}
          <div className="relative flex-1 min-h-0 bg-slate-800 rounded-b-[2rem] overflow-hidden shadow-2xl z-10 group">
               {sessionState === 'rest' ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-800">
                      <WindIcon className="w-16 h-16 text-teal-400 animate-pulse mb-4" />
                      <h3 className="text-2xl font-light text-teal-200">Breathe & Rest</h3>
                      <p className="text-teal-200/60 mt-2 text-xl font-mono">{timer}s</p>
                    </div>
                ) : (
                    <>
                        {loadingAssets ? (
                             <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 z-20 p-6 text-center">
                                <div className="relative mb-4">
                                    <div className="w-12 h-12 border-4 border-slate-700 border-t-teal-500 rounded-full animate-spin"></div>
                                    <Sparkles className="w-5 h-5 text-teal-400 absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 animate-pulse" />
                                </div>
                                <h3 className="text-white font-semibold text-lg mb-2">Generating AI Content</h3>
                                <p className="text-sm text-slate-400 leading-relaxed max-w-[280px]">
                                    Creating high-fidelity visuals and guidance...
                                </p>
                            </div>
                        ) : poseImage ? (
                            <img src={poseImage} alt={currentPose.pose_name} className="w-full h-full object-cover" />
                        ) : (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-800/80">
                                <ImageIcon className="w-16 h-16 opacity-20 mb-2" />
                                <p className="text-xs text-slate-500">Image unavailable</p>
                            </div>
                        )}
                        
                        {/* 
                           MOBILE OVERLAY LOGIC 
                           - Auto-hides after 5s (handled by useEffect)
                           - Shows "Info" button when hidden
                        */}
                        {!loadingAssets && (
                            <>
                                {/* Show Info Button (Visible when overlay is hidden) */}
                                <div className={`absolute bottom-4 right-4 z-30 transition-all duration-500 ease-in-out ${!showPoseInfo ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'}`}>
                                    <button 
                                        onClick={() => setShowPoseInfo(true)}
                                        className="p-3 rounded-full bg-black/40 backdrop-blur-md border border-white/20 text-white shadow-lg active:scale-90 transition-transform"
                                        aria-label="Show Details"
                                    >
                                        <Info className="w-6 h-6" />
                                    </button>
                                </div>

                                {/* Content Overlay (Visible when showPoseInfo is true) */}
                                <div className={`absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black/95 via-black/70 to-transparent z-20 transition-all duration-500 ease-in-out flex flex-col justify-end ${showPoseInfo ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8 pointer-events-none'}`}>
                                    <div className="flex justify-between items-start mb-2">
                                        <div>
                                            <h2 className="text-2xl font-bold leading-none text-white drop-shadow-md">{currentPose.pose_name}</h2>
                                            <p className="text-teal-200 text-sm font-serif italic mt-1 drop-shadow-sm">{currentPose.sanskrit_name}</p>
                                        </div>
                                        <button 
                                            onClick={() => setShowPoseInfo(false)}
                                            className="p-2 bg-white/10 rounded-full text-white/80 hover:bg-white/30 transition-colors"
                                            aria-label="Hide Details"
                                        >
                                            <X className="w-5 h-5" />
                                        </button>
                                    </div>
                                    <p className="text-sm text-white/90 leading-snug line-clamp-3 drop-shadow-sm font-medium">
                                        {currentPose.description}
                                    </p>
                                </div>
                            </>
                        )}
                    </>
                )}
          </div>

          {/* 3. Controls Bar (Fixed Height) */}
          <div className="h-24 flex items-center justify-between px-8 bg-slate-900 flex-shrink-0 relative z-20">
               <div className="flex flex-col">
                   <span className={`text-5xl font-bold font-mono tracking-tighter ${timer < 5 ? 'text-red-400' : 'text-teal-400'}`}>
                     00:{timer.toString().padStart(2, '0')}
                   </span>
               </div>

               <div className="flex items-center gap-6">
                   <button onClick={handleRestartTimer} className="p-3 rounded-full bg-slate-800 text-slate-300 hover:bg-slate-700">
                       <RotateCcw className="w-5 h-5" />
                   </button>
                   <button onClick={() => setIsPaused(!isPaused)} className="w-16 h-16 rounded-full bg-white text-slate-900 flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-transform">
                       {isPaused ? <Play className="w-8 h-8 fill-current ml-1" /> : <Pause className="w-8 h-8 fill-current" />}
                   </button>
                   <button onClick={handleNext} className="p-3 rounded-full bg-slate-800 text-slate-300 hover:bg-slate-700">
                       <SkipForward className="w-5 h-5" />
                   </button>
               </div>
          </div>

          {/* 4. Camera/AI Section (Flex 1 - Takes remaining space) */}
          <div className="flex-1 min-h-[30%] relative bg-black border-t border-slate-800 overflow-hidden">
               <PoseAssistPanel 
                  isActive={sessionState === 'active'}
                  timer={timer}
                  totalDuration={POSE_DURATION}
                  poseName={currentPose.pose_name}
                  description={currentPose.description}
                  compactMode={true} 
               />
          </div>
      </div>


      {/* 
        ========================================
        DESKTOP LAYOUT (Side-by-Side) >= 1024px
        ========================================
      */}
      <div className="hidden lg:flex flex-col h-full bg-slate-900">
          {/* Top Bar / Steps */}
          <div className="h-16 flex-shrink-0 bg-slate-800 flex items-center px-6 overflow-x-auto whitespace-nowrap scrollbar-hide border-b border-slate-700">
            {plan.routine.map((pose, idx) => (
              <div key={idx} className="flex items-center flex-shrink-0">
                <div className={`flex flex-col items-center justify-center w-8 h-8 rounded-full border-2 text-xs font-bold transition-all ${
                  idx === currentStep ? 'bg-teal-500 border-teal-500 text-white scale-110' : 
                  idx < currentStep ? 'bg-teal-900 border-teal-700 text-teal-500' : 'border-slate-600 text-slate-500'
                }`}>
                  {idx + 1}
                </div>
                {idx < totalSteps - 1 && (
                  <div className={`w-12 h-0.5 mx-2 ${idx < currentStep ? 'bg-teal-700' : 'bg-slate-700'}`} />
                )}
              </div>
            ))}
            <div className="ml-auto">
                 <button onClick={onExit} className="text-xs text-slate-400 hover:text-white">Exit Session</button>
            </div>
          </div>

          {/* Main Content Area */}
          <div className="flex-1 w-full max-w-7xl mx-auto p-6 flex flex-row gap-8 items-stretch justify-center pb-20">
            
            {/* Left Column: Main Pose Display & Controls */}
            <div className="w-1/2 flex flex-col space-y-6">
                
                {/* Pose Card */}
                <div className="flex-1 bg-slate-800 rounded-3xl p-1 shadow-2xl relative overflow-hidden min-h-[400px]">
                    {sessionState === 'rest' ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-700/50 rounded-2xl">
                        <WindIcon className="w-16 h-16 text-teal-400 animate-pulse mb-4" />
                        <h3 className="text-2xl font-light text-teal-200">Breathe & Rest</h3>
                        <p className="text-teal-200/60 mt-2 text-sm">{REST_DURATION} seconds</p>
                        </div>
                    ) : (
                        <div className="absolute inset-0 rounded-2xl overflow-hidden bg-slate-950 flex items-center justify-center">
                        {loadingAssets ? (
                            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-900 p-8 text-center">
                                <div className="relative mb-6">
                                    <div className="w-16 h-16 border-4 border-slate-700 border-t-teal-500 rounded-full animate-spin"></div>
                                    <Sparkles className="w-8 h-8 text-teal-500 absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2" />
                                </div>
                                <h3 className="text-xl font-bold text-white mb-2">Generating Session Assets</h3>
                                <p className="text-slate-400 max-w-sm">
                                    Generating high-fidelity reference images and voice guidance...
                                </p>
                            </div>
                        ) : poseImage ? (
                            <img src={poseImage} alt={currentPose.pose_name} className="w-full h-full object-cover" />
                        ) : (
                            <div className="flex flex-col items-center justify-center text-slate-500">
                                <ImageIcon className="w-10 h-10 mb-2 opacity-50" />
                                <p className="text-sm">Image unavailable</p>
                            </div>
                        )}
                        
                        {/* Overlay Info (Desktop - Always Visible) */}
                        {!loadingAssets && (
                          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-slate-900 via-slate-900/80 to-transparent p-8 pt-12">
                              <h2 className="text-4xl font-bold">{currentPose.pose_name}</h2>
                              <p className="text-slate-300 italic text-xl mt-1">{currentPose.sanskrit_name}</p>
                              <p className="text-slate-300 text-sm mt-4 leading-relaxed max-w-lg">{currentPose.description}</p>
                          </div>
                        )}
                        </div>
                    )}
                </div>

                {/* Controls & Timer */}
                <div className="w-full bg-slate-800 rounded-2xl p-4 flex items-center justify-between px-6 border border-slate-700">
                    <div>
                        <div className="text-sm text-slate-400 uppercase tracking-wider font-semibold">
                        {sessionState === 'intro' ? 'Get Ready' : sessionState === 'rest' ? 'Resting' : 'Holding'}
                        </div>
                        <div className="text-5xl font-mono font-bold text-teal-400 mt-1">
                        00:{timer.toString().padStart(2, '0')}
                        </div>
                    </div>

                    <div className="flex items-center space-x-4">
                        <button 
                            onClick={handleRestartTimer}
                            className="p-3 bg-slate-700 text-white rounded-full hover:bg-slate-600 transition-colors"
                            title="Restart Timer"
                        >
                            <RotateCcw className="w-6 h-6" />
                        </button>

                        <button 
                            onClick={() => setIsPaused(!isPaused)}
                            className="w-16 h-16 bg-white text-slate-900 rounded-full flex items-center justify-center hover:scale-105 transition-transform shadow-lg shadow-teal-900/20"
                        >
                        {isPaused ? <Play className="w-8 h-8 ml-1" /> : <Pause className="w-8 h-8" />}
                        </button>
                        
                        <button 
                            onClick={handleNext}
                            className="p-3 bg-slate-700 text-white rounded-full hover:bg-slate-600 transition-colors"
                            title="Next Pose"
                        >
                            <SkipForward className="w-6 h-6" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Right Column: Pose Assist Panel (Beta) */}
            <div className="w-1/2 flex-shrink-0">
                <PoseAssistPanel 
                    isActive={sessionState === 'active'}
                    timer={timer}
                    totalDuration={POSE_DURATION}
                    poseName={currentPose.pose_name}
                    description={currentPose.description}
                />
            </div>
          </div>
      </div>
    </div>
  );
};

const WindIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/></svg>
);