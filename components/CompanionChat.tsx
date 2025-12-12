import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Send, User, Bot, X, Menu, MessageSquare, Sparkles } from 'lucide-react';
import { useProgress } from '@react-three/drei';
import { YogaCanvas } from './YogaCanvas';
import { generateCompanionResponse, generateGeminiTTS } from '../services/geminiService';
import { CompanionPersona, ChatMessage, CompanionMessagePart } from '../types';

interface CompanionChatProps {
  onExit: () => void;
  useGeminiTTS: boolean; // Control Prop
}

export const CompanionChat: React.FC<CompanionChatProps> = ({ onExit, useGeminiTTS }) => {
  const [persona, setPersona] = useState<CompanionPersona>('Friend');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  
  // Fallback State: If Main Mode fails, we temporarily switch visuals to simulation
  const [isFallbackSpeaking, setIsFallbackSpeaking] = useState(false);
  
  // Animation State
  const [currentAnimation, setCurrentAnimation] = useState("Idle");
  const [currentExpression, setCurrentExpression] = useState("default");
  const [latestTextDisplay, setLatestTextDisplay] = useState("");
  
  // Actual 3D Loading State
  const { progress } = useProgress();
  const [isLoading, setIsLoading] = useState(true);

  // Auto-hide loader when progress is 100
  useEffect(() => {
    if (progress >= 100) {
        // Small timeout to ensure visual smoothness
        const t = setTimeout(() => setIsLoading(false), 500);
        return () => clearTimeout(t);
    } else {
        setIsLoading(true);
    }
  }, [progress]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null); // State to pass to Canvas

  // Queue for playing multi-part messages
  const playQueue = useRef<CompanionMessagePart[]>([]);
  const isPlayingQueue = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    return () => {
        mountedRef.current = false;
        audioContextRef.current?.close();
    };
  }, []);

  // Auto-scroll history when open
  useEffect(() => {
    if (showHistory) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, showHistory]);

  // Handle Speech Recognition
  const startListening = () => {
    if (!('webkitSpeechRecognition' in window)) {
      alert("Speech recognition not supported in this browser. Please type your message.");
      return;
    }
    const SpeechRecognition = (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
        if (mountedRef.current) setIsListening(true);
    };
    recognition.onend = () => {
        if (mountedRef.current) setIsListening(false);
    };
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) handleSend(transcript);
    };
    recognition.onerror = (e: any) => {
        console.error("Speech error", e);
        if (mountedRef.current) setIsListening(false);
    }
    recognition.start();
  };

  const initAudio = () => {
    if (!audioContextRef.current) {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioContextRef.current = ctx;
      const ana = ctx.createAnalyser();
      ana.fftSize = 256;
      analyserRef.current = ana;
      setAnalyser(ana); // Trigger re-render to pass to Canvas
    } else if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
  };

  // Helper to decode raw PCM (Linear-16, 24kHz) from Gemini
  const decodePCMData = (buffer: ArrayBuffer, ctx: AudioContext) => {
    const pcm16 = new Int16Array(buffer);
    const sampleRate = 24000; // Gemini Native Audio standard
    const audioBuffer = ctx.createBuffer(1, pcm16.length, sampleRate);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < pcm16.length; i++) {
      // Convert 16-bit PCM to float (-1 to 1)
      channelData[i] = pcm16[i] / 32768.0;
    }
    return audioBuffer;
  };

  const playBrowserTTS = (text: string) => {
        const u = new SpeechSynthesisUtterance(text);
        
        // Strict Female Voice Selection
        const voices = window.speechSynthesis.getVoices();
        // Priority: Any "Female" voice > "Samantha" > "Google US English"
        let femaleVoice = voices.find(v => v.name.toLowerCase().includes('female'));
        if (!femaleVoice) femaleVoice = voices.find(v => v.name.includes('Samantha'));
        if (!femaleVoice) femaleVoice = voices.find(v => v.name === 'Google US English');
        
        if (femaleVoice) u.voice = femaleVoice;
        u.pitch = 1.0;
        u.rate = 1.0;
        
        // Browser TTS doesn't give us audio data for the analyser
        u.onend = () => processQueueNext();
        window.speechSynthesis.speak(u);
  };

  const processQueue = async () => {
    if (!mountedRef.current) return;
    if (isPlayingQueue.current || playQueue.current.length === 0) return;
    isPlayingQueue.current = true;

    const part = playQueue.current.shift();
    if (!part) {
        isPlayingQueue.current = false;
        return;
    }

    // Set Visuals
    setCurrentAnimation(part.animation);
    setCurrentExpression(part.facialExpression);
    setLatestTextDisplay(part.text);
    setIsSpeaking(true);

    try {
      initAudio();
      const ctx = audioContextRef.current!;
      
      // LOGIC: Use Gemini TTS only if enabled
      if (useGeminiTTS) {
          try {
            const audioBuffer = await generateGeminiTTS(part.text);
            
            // MANUALLY Decode PCM data (standard decodeAudioData fails on headerless PCM)
            const decoded = decodePCMData(audioBuffer, ctx);
            
            const source = ctx.createBufferSource();
            source.buffer = decoded;
            
            // Connect to Analyser for Lip Sync
            if (analyserRef.current) {
                source.connect(analyserRef.current);
                analyserRef.current.connect(ctx.destination);
            } else {
                source.connect(ctx.destination);
            }

            source.onended = () => {
                // Delay slightly between parts
                setTimeout(() => {
                    processQueueNext();
                }, 300);
            };
            source.start(0);

          } catch (geminiError) {
            console.warn("Gemini TTS failed, using fallback", geminiError);
            // Trigger visual fallback to simulation
            setIsFallbackSpeaking(true);
            playBrowserTTS(part.text);
          }
      } else {
          // Main Mode OFF -> Direct to Browser TTS
          playBrowserTTS(part.text);
      }

    } catch (e) {
        console.error("Playback error", e);
        processQueueNext();
    }
  };

  const processQueueNext = () => {
     if (!mountedRef.current) return;
     
     // Reset per-utterance flags
     setIsFallbackSpeaking(false);
     
     if (playQueue.current.length > 0) {
         // Continue to next part (re-entrant)
         isPlayingQueue.current = false; // Reset to allow processQueue to run
         processQueue();
     } else {
         // Finished
         setIsSpeaking(false);
         setCurrentAnimation("Idle");
         setCurrentExpression("default");
         isPlayingQueue.current = false;
     }
  };

  const handleSend = async (text: string) => {
    if (!text.trim()) return;

    // Initialize audio context on user interaction
    initAudio();

    const userMsg: ChatMessage = { role: 'user', text, timestamp: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setInputText('');
    setIsProcessing(true);

    try {
      // Convert internal message format to Gemini history format
      const history = messages.map(m => ({
        role: m.role,
        parts: [{ text: m.text }]
      }));

      const responsePart = await generateCompanionResponse(history, persona, text);
      
      const modelMsg: ChatMessage = { role: 'model', text: responsePart.text, parts: [responsePart], timestamp: Date.now() };
      setMessages(prev => [...prev, modelMsg]);
      
      // Queue Playback (now just one item)
      playQueue.current.push(responsePart);
      processQueue();

    } catch (e) {
      console.error("Chat error", e);
    } finally {
      if (mountedRef.current) setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-50 flex flex-col overflow-hidden">
      
      {/* --- Loading Overlay --- */}
      {isLoading && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-indigo-50/90 backdrop-blur-md transition-opacity duration-700">
           <div className="bg-white/90 backdrop-blur-xl p-8 rounded-[2rem] shadow-2xl flex flex-col items-center max-w-xs animate-pulse-slow border border-white/60">
              <div className="relative mb-6">
                <div className="absolute inset-0 bg-indigo-500 blur-xl opacity-20 rounded-full animate-pulse"></div>
                <div className="relative w-16 h-16 bg-gradient-to-tr from-indigo-500 to-purple-500 rounded-2xl flex items-center justify-center shadow-lg transform rotate-3">
                    <Sparkles className="w-8 h-8 text-white animate-spin-slow" />
                </div>
              </div>
              <h3 className="text-lg font-bold text-slate-800 text-center mb-1">Summoning Guide...</h3>
              <p className="text-sm text-slate-500 text-center mb-6 leading-relaxed">
                Loading AI companion assets.
              </p>
              
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                 <div 
                   className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-300 ease-out"
                   style={{ width: `${progress}%` }}
                 />
              </div>
              <p className="text-xs text-slate-400 mt-2 font-medium">{Math.round(progress)}%</p>
           </div>
        </div>
      )}

      {/* --- 3D Background Layer --- */}
      <div className="absolute inset-0 z-0">
        <div className="w-full h-full bg-gradient-to-b from-indigo-50/50 to-white">
            <YogaCanvas 
                isSpeaking={isSpeaking} 
                currentAnimation={currentAnimation}
                currentExpression={currentExpression}
                // FIX: Pass null if in Browser Mode OR if we are handling a Fallback error.
                // This triggers the Avatar's simulation mode.
                audioAnalyser={(useGeminiTTS && !isFallbackSpeaking) ? analyser : null} 
            />
        </div>
      </div>

      {/* --- Top Bar (Floating) --- */}
      <div className="absolute top-0 left-0 right-0 z-20 p-2 sm:p-4 flex justify-between items-center pointer-events-none">
         <div className="flex space-x-2 pointer-events-auto">
            <button 
                onClick={() => setShowHistory(!showHistory)}
                className="p-2 sm:p-3 bg-white/80 backdrop-blur-md rounded-full shadow-sm hover:bg-white text-slate-700 transition-all"
            >
                {showHistory ? <X className="w-5 h-5"/> : <Menu className="w-5 h-5" />}
            </button>
         </div>
         
         <div className="bg-white/80 backdrop-blur-md px-3 py-1.5 sm:px-4 sm:py-2 rounded-full shadow-sm pointer-events-auto flex items-center space-x-2">
            <Sparkles className="w-3 h-3 sm:w-4 sm:h-4 text-teal-600" />
            <select 
                value={persona}
                onChange={(e) => setPersona(e.target.value as CompanionPersona)}
                className="bg-transparent text-xs sm:text-sm font-semibold text-slate-700 outline-none cursor-pointer max-w-[100px] sm:max-w-none"
            >
                <option value="Friend">Yoga Friend</option>
                <option value="Teacher">Instructor</option>
                <option value="Motivator">Motivator</option>
            </select>
         </div>

         <button 
            onClick={onExit}
            className="pointer-events-auto p-2 sm:p-3 bg-white/80 backdrop-blur-md rounded-full shadow-sm hover:bg-red-50 text-slate-500 hover:text-red-500 transition-all"
         >
            <X className="w-5 h-5" />
         </button>
      </div>

      {/* --- Sidebar (History) --- */}
      <div className={`absolute top-0 left-0 bottom-0 w-full max-w-[300px] bg-white/95 backdrop-blur-xl shadow-2xl z-30 transform transition-transform duration-300 ease-in-out ${showHistory ? 'translate-x-0' : '-translate-x-full'}`}>
         <div className="flex flex-col h-full">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-bold text-slate-800 flex items-center">
                    <MessageSquare className="w-5 h-5 mr-2 text-teal-600" />
                    Conversation
                </h3>
                <button onClick={() => setShowHistory(false)} className="p-2 hover:bg-slate-100 rounded-full">
                    <X className="w-4 h-4 text-slate-400" />
                </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 && (
                    <p className="text-center text-sm text-slate-400 mt-10">No messages yet. Say hello!</p>
                )}
                {messages.map((msg, i) => (
                    <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                        <span className="text-[10px] text-slate-400 mb-1 uppercase tracking-wider">{msg.role}</span>
                        <div className={`max-w-[90%] rounded-2xl p-3 text-sm ${
                            msg.role === 'user' 
                            ? 'bg-slate-800 text-white rounded-tr-none' 
                            : 'bg-slate-100 text-slate-800 rounded-tl-none'
                        }`}>
                            {msg.text}
                        </div>
                    </div>
                ))}
                <div ref={chatEndRef} />
            </div>
         </div>
      </div>

      {/* --- Main Interaction Area --- */}
      <div className="flex-1 flex flex-col justify-end z-10 relative pointer-events-none pb-[env(safe-area-inset-bottom)]">
        
        {/* Latest Response Overlay */}
        {latestTextDisplay && !showHistory && (
            <div className="mb-4 sm:mb-6 px-4 flex justify-center w-full">
                <div className="bg-slate-900/70 backdrop-blur-md text-white px-6 py-4 sm:px-8 sm:py-6 rounded-3xl shadow-xl max-w-2xl text-center pointer-events-auto transform transition-all hover:bg-slate-900/80 border border-white/10">
                    <p className="text-base sm:text-xl font-medium leading-relaxed font-serif tracking-wide text-shadow-sm">
                        "{latestTextDisplay}"
                    </p>
                </div>
            </div>
        )}

        {/* Input Bar */}
        <div className="bg-white/80 backdrop-blur-lg border-t border-slate-200/50 p-3 sm:p-4 pointer-events-auto">
            <div className="max-w-2xl mx-auto flex items-center space-x-2 sm:space-x-3">
                 <button
                    onClick={startListening}
                    disabled={isProcessing}
                    className={`p-3 sm:p-4 rounded-full transition-all duration-300 shadow-sm ${
                    isListening ? 'bg-red-500 text-white animate-pulse scale-110' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                    }`}
                >
                    {isListening ? <MicOff className="w-5 h-5 sm:w-6 sm:h-6" /> : <Mic className="w-5 h-5 sm:w-6 sm:h-6" />}
                </button>
                
                <div className="flex-1 relative">
                    <input 
                        type="text"
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSend(inputText)}
                        placeholder="Ask your companion..."
                        disabled={isProcessing}
                        className="w-full pl-4 pr-3 sm:pl-6 sm:pr-4 py-3 sm:py-4 rounded-full bg-white border border-slate-200 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none shadow-sm text-slate-700 text-sm sm:text-base disabled:opacity-50 disabled:bg-slate-100"
                    />
                </div>
                
                <button
                    onClick={() => handleSend(inputText)}
                    disabled={!inputText.trim() || isProcessing}
                    className="p-3 sm:p-4 bg-teal-600 text-white rounded-full hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-md hover:shadow-lg transition-all"
                >
                    <Send className="w-5 h-5 sm:w-6 sm:h-6" />
                </button>
            </div>
            <div className="text-center mt-2 h-4">
                 <p className="text-[10px] text-slate-400 font-medium tracking-widest uppercase">{isProcessing ? 'Thinking...' : isSpeaking ? 'Speaking...' : isListening ? 'Listening...' : ''}</p>
            </div>
        </div>
      </div>

    </div>
  );
};