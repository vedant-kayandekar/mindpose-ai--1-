import React, { useState, useEffect, useRef } from 'react';
import { 
  Leaf, 
  RotateCcw, 
  AlertTriangle, 
  ChevronRight, 
  Activity,
  Wind,
  CheckCircle2,
  Clock,
  Play,
  Volume2,
  Pause,
  MessageCircle,
  Sparkles,
  Heart,
  Zap,
  Flower2,
  ShieldCheck,
  Timer,
  Home,
  User,
  LayoutGrid,
  Menu,
  Brain,
  Settings,
  Rocket,
  ScanFace,
  Cpu,
  Laptop
} from 'lucide-react';

import { AppState, UserPreferences, YogaPlan, YogaIssue, ExperienceLevel } from './types';
import { generateYogaPlan } from './services/geminiService';
import { YogaCanvas } from './components/YogaCanvas';
import { GuidedSession } from './components/GuidedSession';
import { CompanionChat } from './components/CompanionChat';

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.LANDING);
  const [preferences, setPreferences] = useState<UserPreferences>({
    issue: 'Stress',
    level: 'Beginner',
    duration: 15, // Default internal duration
    age: 30,
  });
  const [yogaPlan, setYogaPlan] = useState<YogaPlan | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false); 
  
  // TTS Mode State (Global)
  // true = Gemini (Main), false = Browser (Testing)
  const [useGeminiTTS, setUseGeminiTTS] = useState(true);

  // Model Loading State
  const [modelLoaded, setModelLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // Robust Image Loading Check
  useEffect(() => {
     if (imgRef.current && imgRef.current.complete && !modelLoaded) {
         setModelLoaded(true);
     }
  }, []);
  
  // TTS Refs
  const synthesisRef = useRef<SpeechSynthesis | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      synthesisRef.current = window.speechSynthesis;
    }
    return () => {
      if (synthesisRef.current) synthesisRef.current.cancel();
    };
  }, []);

  const handleStart = () => setAppState(AppState.FORM);

  const handleGenerate = async () => {
    setAppState(AppState.LOADING);
    setErrorMsg(null);
    try {
      const plan = await generateYogaPlan(preferences);
      setYogaPlan(plan);
      setAppState(AppState.RESULTS);
    } catch (err) {
      console.error(err);
      setErrorMsg("We couldn't generate your plan right now. Please check your connection and try again.");
      setAppState(AppState.ERROR);
    }
  };

  const handleReset = () => {
    if (synthesisRef.current) synthesisRef.current.cancel();
    setIsSpeaking(false);
    setAppState(AppState.FORM);
    setYogaPlan(null);
  };

  const toggleSpeech = () => {
    if (!synthesisRef.current || !yogaPlan?.audio_script) return;

    if (isSpeaking) {
      synthesisRef.current.cancel();
      setIsSpeaking(false);
    } else {
      // For the long plan overview, we default to browser TTS for stability/length,
      // but we could extend this to use Gemini if requested. 
      // For now, keeping overview as Browser TTS to save quota for the interactive parts.
      const u = new SpeechSynthesisUtterance(yogaPlan.audio_script);
      u.rate = 0.9;
      u.pitch = 1.0;
      u.onend = () => setIsSpeaking(false);
      u.onerror = () => setIsSpeaking(false);
      const voices = synthesisRef.current.getVoices();
      const preferredVoice = voices.find(v => v.name.includes('Female') || v.name.includes('Google US English'));
      if (preferredVoice) u.voice = preferredVoice;

      utteranceRef.current = u;
      synthesisRef.current.speak(u);
      setIsSpeaking(true);
    }
  };

  // --- Components ---
  
  const ModelLoader = () => (
    <div className="absolute inset-0 flex flex-col items-center justify-center z-20 pointer-events-none bg-indigo-50/50 backdrop-blur-sm transition-opacity duration-500">
       <div className="bg-white/90 backdrop-blur-xl p-8 rounded-[2rem] shadow-2xl flex flex-col items-center max-w-xs animate-pulse-slow border border-white/60">
          <div className="relative mb-6">
            <div className="absolute inset-0 bg-indigo-500 blur-xl opacity-20 rounded-full animate-pulse"></div>
            <div className="relative w-16 h-16 bg-gradient-to-tr from-indigo-500 to-purple-500 rounded-2xl flex items-center justify-center shadow-lg transform rotate-3">
                <Sparkles className="w-8 h-8 text-white animate-spin-slow" />
            </div>
          </div>
          <h3 className="text-lg font-bold text-slate-800 text-center mb-1">Summoning MindPose...</h3>
          <p className="text-sm text-slate-500 text-center mb-6 leading-relaxed">
            Preparing your personal 3D wellness guide.
          </p>
          
          <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
             <div className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 w-full animate-indeterminate-bar"></div>
          </div>
       </div>
    </div>
  );

  // --- Views ---

  if (appState === AppState.SESSION && yogaPlan) {
    return <GuidedSession plan={yogaPlan} onExit={() => setAppState(AppState.RESULTS)} useGeminiTTS={useGeminiTTS} />;
  }
  
  if (appState === AppState.COMPANION) {
    return <CompanionChat onExit={() => setAppState(AppState.LANDING)} useGeminiTTS={useGeminiTTS} />;
  }

  if (appState === AppState.LANDING) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 font-sans overflow-hidden relative selection:bg-indigo-100 flex flex-col">
          
        {/* Background Ambient Glow (Shared) */}
        <div className="fixed inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-blue-200/40 rounded-full blur-[120px] mix-blend-multiply animate-pulse-slow"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-purple-200/40 rounded-full blur-[120px] mix-blend-multiply animate-pulse-slow"></div>
          {/* Central Halo for Avatar */}
          <div className="absolute top-[20%] left-1/2 transform -translate-x-1/2 w-[400px] h-[400px] bg-indigo-300/20 rounded-full blur-[80px]"></div>
        </div>

        {/* Header */}
        <header className="fixed top-0 left-0 right-0 z-50 px-6 py-5 flex items-center justify-between pointer-events-none">
            <div className="flex items-center gap-2 pointer-events-auto">
                <div className="w-8 h-8 bg-gradient-to-tr from-indigo-600 to-purple-600 rounded-lg flex items-center justify-center text-white font-bold text-lg shadow-lg shadow-indigo-500/30">M</div>
                <span className="text-xl font-bold text-slate-900 tracking-tight">MindPose AI</span>
            </div>

            {/* Desktop Navigation Links (Visible >= 1024px) */}
            <nav className="hidden lg:flex items-center space-x-1 bg-white/50 backdrop-blur-md px-2 py-1.5 rounded-full border border-white/60 shadow-sm pointer-events-auto">
                <button onClick={() => setAppState(AppState.LANDING)} className="px-5 py-2 text-sm font-semibold text-indigo-700 bg-white rounded-full shadow-sm transition-all hover:scale-105">Home</button>
                <button onClick={() => setAppState(AppState.COMPANION)} className="px-5 py-2 text-sm font-medium text-slate-600 hover:text-indigo-600 hover:bg-white/50 rounded-full transition-all">Chat</button>
                <button onClick={() => handleStart()} className="px-5 py-2 text-sm font-medium text-slate-600 hover:text-indigo-600 hover:bg-white/50 rounded-full transition-all">Yoga</button>
                <button className="px-5 py-2 text-sm font-medium text-slate-600 hover:text-indigo-600 hover:bg-white/50 rounded-full transition-all">Profile</button>
            </nav>

            <div className="flex items-center gap-3 pointer-events-auto">
                {/* TTS Toggle Switch */}
                <button 
                  onClick={() => setUseGeminiTTS(!useGeminiTTS)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold transition-all border shadow-sm ${
                    useGeminiTTS 
                      ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700' 
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                  title={useGeminiTTS ? "Main Mode: High Quality AI Voice" : "Test Mode: Browser Voice (Saves Quota)"}
                >
                  {useGeminiTTS ? <Cpu className="w-3.5 h-3.5" /> : <Laptop className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{useGeminiTTS ? 'Main Mode' : 'Testing Mode'}</span>
                </button>

                <button className="p-2 rounded-full hover:bg-white/50 transition-colors lg:hidden">
                    <Menu className="w-6 h-6 text-slate-800" />
                </button>
            </div>
        </header>


        {/* =====================================================================================
            MOBILE VIEW (< 1024px) - "MindPose AI Dashboard"
           ===================================================================================== */}
        <div className="lg:hidden flex-1 relative flex flex-col justify-between pt-20 pb-24">
            
              {/* Avatar Layer */}
              <div className="absolute top-[5%] w-full h-[60vh] flex items-center justify-center z-0 pointer-events-none">
                  {!modelLoaded && !imgError && <ModelLoader />}
                  
                  {!imgError ? (
                      <img 
                        ref={imgRef}
                        src="model.png" 
                        onLoad={() => setModelLoaded(true)}
                        onError={() => { setImgError(true); setModelLoaded(true); }}
                        alt="MindPose Avatar" 
                        style={{ opacity: modelLoaded ? 1 : 0 }}
                        className={`w-full h-full object-contain drop-shadow-2xl animate-float transition-opacity duration-700`}
                      />
                  ) : (
                      <div className="w-full h-full relative">
                        <YogaCanvas isSpeaking={false} currentAnimation="Idle" />
                      </div>
                  )}
              </div>

              {/* Mobile Grid */}
              <div className="relative z-10 w-full max-w-sm mx-auto px-4 mt-16 sm:mt-24 grid grid-cols-2 gap-x-[140px] gap-y-6 md:gap-x-[250px]">
                  
                  {/* TL: Chat -> Companion */}
                  <button 
                    onClick={() => setAppState(AppState.COMPANION)}
                    className="glass-panel p-4 rounded-[2rem] flex flex-col items-center text-center gap-3 active:scale-95 transition-transform duration-300 shadow-xl shadow-indigo-900/5 bg-white/40"
                  >
                      <div className="w-12 h-12 rounded-full bg-white/80 flex items-center justify-center shadow-sm text-indigo-600">
                        <MessageCircle className="w-6 h-6" />
                      </div>
                      <span className="text-sm font-bold text-slate-800 leading-tight">AI Chat<br/>Companion</span>
                  </button>

                  {/* TR: Session -> Form (Start Session) */}
                  <button 
                    onClick={handleStart}
                    className="glass-panel p-4 rounded-[2rem] flex flex-col items-center text-center gap-3 active:scale-95 transition-transform duration-300 shadow-xl shadow-indigo-900/5 bg-white/40"
                  >
                      <div className="w-12 h-12 rounded-full bg-white/80 flex items-center justify-center shadow-sm text-teal-600">
                        <Flower2 className="w-6 h-6" />
                      </div>
                      <span className="text-sm font-bold text-slate-800 leading-tight">Start Guided<br/>Session</span>
                  </button>

                  {/* BL: Mental Wellness -> Companion */}
                  <button 
                    onClick={() => setAppState(AppState.COMPANION)}
                    className="glass-panel p-4 rounded-[2rem] flex flex-col items-center text-center gap-3 active:scale-95 transition-transform duration-300 shadow-xl shadow-indigo-900/5 bg-white/40"
                  >
                      <div className="w-12 h-12 rounded-full bg-white/80 flex items-center justify-center shadow-sm text-purple-600">
                        <Brain className="w-6 h-6" />
                      </div>
                      <span className="text-sm font-bold text-slate-800 leading-tight">Mental<br/>Wellness Tutor</span>
                  </button>

                  {/* BR: Generate Plan -> Form (Start Session) */}
                  <button 
                    onClick={handleStart}
                    className="glass-panel p-4 rounded-[2rem] flex flex-col items-center text-center gap-3 active:scale-95 transition-transform duration-300 shadow-xl shadow-indigo-900/5 bg-white/40"
                  >
                      <div className="w-12 h-12 rounded-full bg-white/80 flex items-center justify-center shadow-sm text-pink-600">
                        <Settings className="w-6 h-6" />
                      </div>
                      <span className="text-sm font-bold text-slate-800 leading-tight">Generate<br/>Yoga Plan</span>
                  </button>
              </div>

              {/* Mobile Bottom Card: Realtime Pose Correction */}
              <div className="w-full px-4 mt-auto mb-6 relative z-20">
                  <button 
                    onClick={handleStart}
                    className="w-full max-w-md mx-auto bg-white/80 backdrop-blur-xl p-4 rounded-3xl shadow-xl border border-white flex items-center gap-4 active:scale-[0.98] transition-transform text-left"
                  >
                      <div className="w-16 h-16 bg-indigo-100 rounded-2xl flex items-center justify-center flex-shrink-0 text-indigo-600">
                        <ScanFace className="w-8 h-8" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-lg">Realtime Pose Correction</h3>
                        <p className="text-sm text-slate-500 leading-snug">
                          Use AI vision to correct your form safely.
                        </p>
                      </div>
                  </button>
              </div>

              {/* Mobile Bottom Nav */}
              <nav className="fixed bottom-0 left-0 right-0 nav-glass pb-safe pt-2 px-6 z-50">
                <div className="max-w-md mx-auto flex justify-between items-center h-16">
                    <button className="flex flex-col items-center gap-1 text-indigo-600">
                    <Home className="w-6 h-6 fill-current" />
                    <span className="text-[10px] font-medium">Home</span>
                    </button>
                    <button 
                    onClick={() => setAppState(AppState.COMPANION)}
                    className="flex flex-col items-center gap-1 text-slate-400 hover:text-indigo-600 transition-colors"
                    >
                    <MessageCircle className="w-6 h-6" />
                    <span className="text-[10px] font-medium">Chat</span>
                    </button>
                    <button 
                    onClick={handleStart}
                    className="flex flex-col items-center gap-1 text-slate-400 hover:text-indigo-600 transition-colors"
                    >
                    <div className="relative">
                        <Flower2 className="w-6 h-6" />
                    </div>
                    <span className="text-[10px] font-medium">Yoga</span>
                    </button>
                    <button className="flex flex-col items-center gap-1 text-slate-400 hover:text-indigo-600 transition-colors">
                    <User className="w-6 h-6" />
                    <span className="text-[10px] font-medium">Profile</span>
                    </button>
                </div>
              </nav>
        </div>


        {/* =====================================================================================
            DESKTOP VIEW (>= 1024px) - "Orbit Layout" (Updated with Mobile Card Styles)
           ===================================================================================== */}
        <div className="hidden lg:flex flex-row items-center justify-center w-full h-screen p-4 pt-20 relative">
              
              {/* Left Orbit (Companion Features) */}
              <div className="w-1/4 flex flex-col gap-6 items-end z-20">
                
                {/* Chat Card (Style Match) */}
                <button 
                    onClick={() => setAppState(AppState.COMPANION)}
                    className="w-64 glass-panel p-6 rounded-[2rem] flex flex-col items-center text-center gap-4 hover:scale-105 transition-transform duration-300 shadow-xl shadow-indigo-900/5 bg-white/40 cursor-pointer"
                >
                    <div className="w-14 h-14 rounded-full bg-white/80 flex items-center justify-center shadow-sm text-indigo-600">
                      <MessageCircle className="w-7 h-7" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-800 leading-tight">AI Chat<br/>Companion</h3>
                      <p className="text-xs text-slate-500 mt-1">Chat & Vent</p>
                    </div>
                </button>

                {/* Mental Wellness (Style Match) */}
                <button 
                    onClick={() => setAppState(AppState.COMPANION)}
                    className="w-56 glass-panel p-5 rounded-[2rem] flex flex-row-reverse items-center justify-between gap-3 hover:scale-105 transition-transform duration-300 shadow-xl shadow-indigo-900/5 bg-white/40 cursor-pointer text-right"
                >
                    <div className="w-12 h-12 rounded-full bg-white/80 flex items-center justify-center shadow-sm text-purple-600 flex-shrink-0">
                      <Brain className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800 leading-tight">Mental<br/>Wellness</h3>
                    </div>
                </button>

              </div>

              {/* Center Hero (Model) */}
              <div className="relative z-10 w-2/4 h-full flex items-center justify-center animate-float">
                  {!modelLoaded && !imgError && <ModelLoader />}
                  
                  {!imgError ? (
                      <img 
                        ref={imgRef}
                        src="model.png" 
                        onLoad={() => setModelLoaded(true)}
                        onError={() => { setImgError(true); setModelLoaded(true); }}
                        alt="MindPose AI Model" 
                        style={{ opacity: modelLoaded ? 1 : 0 }}
                        className={`h-[85%] w-full object-contain drop-shadow-2xl relative z-10 transition-opacity duration-700`} 
                      />
                  ) : (
                      <div className="h-full w-full relative">
                          <YogaCanvas isSpeaking={false} currentAnimation="Idle" />
                      </div>
                  )}
              </div>

              {/* Right Orbit (Yoga Features) */}
              <div className="w-1/4 flex flex-col gap-6 items-start z-20">
                
                {/* Session Card (Style Match) */}
                <button 
                    onClick={handleStart}
                    className="w-64 glass-panel p-6 rounded-[2rem] flex flex-col items-center text-center gap-4 hover:scale-105 transition-transform duration-300 shadow-xl shadow-indigo-900/5 bg-white/40 cursor-pointer"
                >
                    <div className="w-14 h-14 rounded-full bg-white/80 flex items-center justify-center shadow-sm text-teal-600">
                      <Flower2 className="w-7 h-7" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-800 leading-tight">Start Guided<br/>Session</h3>
                      <p className="text-xs text-slate-500 mt-1">Begin Flow</p>
                    </div>
                </button>

                {/* Generate Plan (Style Match) */}
                 <button 
                    onClick={handleStart}
                    className="w-56 glass-panel p-5 rounded-[2rem] flex flex-row items-center justify-between gap-3 hover:scale-105 transition-transform duration-300 shadow-xl shadow-indigo-900/5 bg-white/40 cursor-pointer text-left"
                >
                    <div className="w-12 h-12 rounded-full bg-white/80 flex items-center justify-center shadow-sm text-pink-600 flex-shrink-0">
                      <Settings className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800 leading-tight">Generate<br/>Plan</h3>
                    </div>
                </button>

              </div>
        </div>

      </div>
    );
  }

  if (appState === AppState.FORM) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-[Quicksand]">
        <div className="max-w-xl w-full bg-white rounded-3xl shadow-xl overflow-hidden">
          <div className="bg-indigo-600 p-6 text-white text-center relative">
             <button onClick={() => setAppState(AppState.LANDING)} className="absolute left-4 top-6 text-indigo-100 hover:text-white">Back</button>
             <h2 className="text-2xl font-semibold">Customize Your Flow</h2>
          </div>
          
          <div className="p-8 space-y-6">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">Primary Goal</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['Stress', 'Back pain', 'Low flexibility'] as YogaIssue[]).map((issue) => (
                  <button
                    key={issue}
                    onClick={() => setPreferences({ ...preferences, issue })}
                    className={`px-4 py-3 rounded-xl border text-sm font-medium transition-all ${
                      preferences.issue === issue
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-sm'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-200'
                    }`}
                  >
                    {issue}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">Experience Level</label>
              <select
                value={preferences.level}
                onChange={(e) => setPreferences({ ...preferences, level: e.target.value as ExperienceLevel })}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">Age</label>
              <input
                type="number"
                min="10"
                max="100"
                value={preferences.age}
                onChange={(e) => setPreferences({ ...preferences, age: parseInt(e.target.value) })}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <button
              onClick={handleGenerate}
              className="w-full py-4 text-lg font-medium text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors shadow-lg hover:shadow-xl mt-4"
            >
              Generate Plan
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (appState === AppState.LOADING) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center font-[Quicksand]">
        <div className="relative">
          <div className="w-16 h-16 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <Leaf className="w-6 h-6 text-indigo-600 animate-pulse" />
          </div>
        </div>
        <h3 className="mt-8 text-2xl font-semibold text-slate-800">Designing your routine...</h3>
        <p className="mt-2 text-slate-500 max-w-sm">
          Gemini 3 Pro is crafting a safe sequence for your {preferences.issue.toLowerCase()}.
        </p>
      </div>
    );
  }

  if (appState === AppState.ERROR) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center font-[Quicksand]">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mb-6">
          <AlertTriangle className="w-8 h-8 text-red-600" />
        </div>
        <h3 className="text-2xl font-semibold text-slate-800">Oops!</h3>
        <p className="mt-2 text-slate-600 max-w-sm mb-8">{errorMsg}</p>
        <button
          onClick={() => setAppState(AppState.FORM)}
          className="px-6 py-3 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  // RESULTS
  if (appState === AppState.RESULTS && yogaPlan) {
    return (
      <div className="min-h-screen bg-slate-50 font-[Quicksand]">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Leaf className="w-6 h-6 text-indigo-600" />
              <span className="font-semibold text-slate-800 hidden sm:block">MindPose AI</span>
            </div>
            <div className="flex items-center space-x-4">
              <button onClick={handleReset} className="flex items-center text-sm font-medium text-slate-500 hover:text-slate-800 transition-colors">
                <RotateCcw className="w-4 h-4 mr-1" />
                New Session
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-8">
              <div className="bg-white rounded-3xl p-8 shadow-sm border border-slate-100">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6">
                  <div>
                    <h1 className="text-3xl font-bold text-slate-800">Your Personal Flow</h1>
                    <p className="text-slate-500 mt-1">
                      Targeting {preferences.issue} • {preferences.level}
                    </p>
                  </div>
                  <button 
                    onClick={() => setAppState(AppState.SESSION)}
                    className="mt-4 sm:mt-0 flex items-center px-6 py-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 shadow-lg hover:shadow-xl transition-all font-semibold"
                  >
                    <Play className="w-5 h-5 mr-2" />
                    Start Guided Session
                  </button>
                </div>
                
                <div className="bg-amber-50 rounded-xl p-4 border border-amber-100 mb-6">
                  <h4 className="flex items-center text-amber-800 font-semibold mb-2">
                    <AlertTriangle className="w-4 h-4 mr-2" />
                    Safety First
                  </h4>
                  <ul className="text-sm text-amber-700 space-y-1 ml-6 list-disc">
                    {yogaPlan.safety.map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                </div>
              </div>

              <section className="space-y-6">
                <div className="flex items-center space-x-2">
                  <Activity className="w-5 h-5 text-indigo-600" />
                  <h2 className="text-xl font-semibold text-slate-800">Sequence</h2>
                </div>
                <div className="space-y-4">
                  {yogaPlan.routine.map((pose, index) => (
                    <div key={index} className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 hover:shadow-md transition-shadow">
                      <div className="flex flex-col md:flex-row md:items-start gap-4">
                        <div className="flex-shrink-0 w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center text-slate-500 font-bold text-lg">
                          {index + 1}
                        </div>
                        <div className="flex-grow">
                          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between mb-2">
                            <h3 className="text-lg font-bold text-slate-800">{pose.pose_name}</h3>
                            <span className="text-sm text-slate-400 italic font-medium">{pose.sanskrit_name}</span>
                          </div>
                          <p className="text-slate-600 mb-4 leading-relaxed">{pose.description}</p>
                          <div className="flex flex-wrap gap-3 text-sm">
                            <div className="px-3 py-1 bg-blue-50 text-blue-700 rounded-lg flex items-center">
                              <Clock className="w-3 h-3 mr-2" />
                              30s hold
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <section className="space-y-4">
                  <div className="flex items-center space-x-2">
                    <Wind className="w-5 h-5 text-indigo-600" />
                    <h2 className="text-xl font-semibold text-slate-800">Breath Work</h2>
                  </div>
                  <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 h-full">
                    {yogaPlan.breathing.map((b, idx) => (
                      <div key={idx} className="mb-4 last:mb-0">
                        <h4 className="font-semibold text-slate-800">{b.name}</h4>
                        <p className="text-sm text-slate-500 mt-1">{b.pattern}</p>
                        <p className="text-sm text-slate-600 mt-2">{b.notes}</p>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="space-y-4">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-5 h-5 text-indigo-600" />
                    <h2 className="text-xl font-semibold text-slate-800">Wellness Tips</h2>
                  </div>
                  <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 h-full">
                    <ul className="space-y-3">
                      {yogaPlan.diet.map((tip, idx) => (
                        <li key={idx} className="flex items-start text-sm text-slate-600">
                          <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full mt-1.5 mr-3 flex-shrink-0"></span>
                          {tip}
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              </div>
            </div>

            <div className="lg:col-span-1 space-y-8">
              <div className="sticky top-24 space-y-8">
                <div className="bg-white rounded-3xl p-2 shadow-sm border border-slate-100">
                  <div className="aspect-square w-full relative rounded-2xl overflow-hidden">
                    <YogaCanvas isSpeaking={isSpeaking} />
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-100">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center space-x-2">
                      <Volume2 className="w-5 h-5 text-indigo-600" />
                      <h2 className="text-lg font-semibold text-slate-800">Guided Audio</h2>
                    </div>
                    <button
                      onClick={toggleSpeech}
                      className={`p-3 rounded-full transition-all duration-200 ${
                        isSpeaking 
                          ? 'bg-rose-100 text-rose-600 hover:bg-rose-200' 
                          : 'bg-indigo-100 text-indigo-600 hover:bg-indigo-200'
                      }`}
                    >
                      {isSpeaking ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    </button>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-4 h-64 overflow-y-auto border border-slate-100 relative">
                     <p className="text-slate-600 text-sm leading-7 whitespace-pre-wrap font-serif">
                       {yogaPlan.audio_script}
                     </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <footer className="mt-16 pt-8 border-t border-slate-200 text-center">
            <p className="text-slate-400 text-sm">
              This app is for educational and wellness support only and is not a substitute for professional medical advice.
            </p>
            <p className="text-slate-300 text-xs mt-2">Powered by Gemini 3 Pro Preview</p>
          </footer>
        </main>
      </div>
    );
  }

  return null;
};

export default App;